import type { BillDetailResponse } from "@/app/bill/components/OrganizerBillDetailScreen";
import { balance, type Group } from "../groups/model";
type Value = string | number;
export type Report = {
  title: string;
  sections: { sheet: string; headers: string[]; rows: Value[][] }[];
};
export function billReport({
  bill: b,
  participants: p,
  items,
  charges: c,
}: BillDetailResponse): Report {
  return {
    title: b.name,
    sections: [
      {
        sheet: "Ringkasan",
        headers: ["Split Bill", "Keterangan"],
        rows: [
          ["Tagihan", b.name],
          ["Tanggal", b.date],
          ["Tempat", b.merchant || "-"],
          ["Subtotal", items.reduce((s, i) => s + i.total, 0)],
          [
            c.taxTreatment === "included" ? "Pajak (termasuk)" : "Pajak",
            c.taxAmount,
          ],
          ["Layanan", c.serviceChargeAmount],
          ["Diskon", c.discountAmount],
          ["Total", p.reduce((s, x) => s + x.finalTotal, 0)],
        ],
      },
      {
        sheet: "Peserta",
        headers: ["Nama", "Bagian awal", "Total (Rp)", "Pembayaran"],
        rows: p.map((x) => [
          x.name,
          x.allocatedTotal,
          x.finalTotal,
          x.isOrganizer
            ? "Organizer"
            : x.payment?.status === "Paid"
              ? "Lunas"
              : x.payment?.status === "Waiting Confirmation"
                ? "Menunggu konfirmasi"
                : "Belum lunas",
        ]),
      },
      {
        sheet: "Item",
        headers: ["Nama", "Jumlah", "Harga satuan", "Total (Rp)"],
        rows: items.map((i) => [
          i.name,
          String(i.quantity),
          i.unitPrice,
          i.total,
        ]),
      },
      {
        sheet: "Pembagian",
        headers: ["Item", "Peserta", "Bagian (Rp)"],
        rows: items.flatMap((i) =>
          i.allocations.map((x) => [i.name, x.participantName, x.amount]),
        ),
      },
    ],
  };
}
export function groupReport(g: Group): Report {
  const b = balance(g);
  return {
    title: g.name,
    sections: [
      {
        sheet: "Ringkasan",
        headers: ["Shared Expenses", "Keterangan"],
        rows: [
          ["Grup", g.name],
          ["Periode", g.end ? g.start + " s/d " + g.end : "Tanpa batas"],
          ["Anggota", String(g.people.length)],
          ["Total", b.total],
        ],
      },
      {
        sheet: "Saldo",
        headers: ["Nama", "Status", "Nominal (Rp)"],
        rows: b.rows.map((x) => [
          x.name,
          x.net > 0 ? "Terima" : x.net < 0 ? "Bayar" : "Impas",
          Math.abs(x.net),
        ]),
      },
      {
        sheet: "Pengeluaran",
        headers: ["Tanggal", "Nama", "Dibayar oleh", "Total (Rp)"],
        rows: g.expenses.map((x) => [x.date, x.name, g.people[x.by], x.amount]),
      },
      {
        sheet: "Pembagian",
        headers: ["Tanggal", "Pengeluaran", "Anggota", "Bagian (Rp)"],
        rows: g.expenses.flatMap((x) =>
          x.parts.flatMap((n, i) =>
            n ? [[x.date, x.name, g.people[i], n]] : [],
          ),
        ),
      },
      {
        sheet: "Item",
        headers: ["Pengeluaran", "Item", "Peserta", "Subtotal (Rp)"],
        rows: g.expenses.flatMap((e) =>
          (e.items || []).map((t) => [
            e.name,
            t.name,
            g.people.filter((_, k) => t.who[k]).join(", "),
            t.amount,
          ]),
        ),
      },
      {
        sheet: "Pelunasan",
        headers: ["Dari", "Ke", "Jumlah (Rp)", "Status", "Tanggal"],
        rows: [...g.due, ...g.payments].map((t) => [
          g.people[t.from],
          g.people[t.to],
          t.amount,
          t.state === "paid"
            ? "Lunas"
            : t.state === "pending"
              ? "Menunggu konfirmasi"
              : "Belum lunas",
          t.date?.slice(0, 10) || "-",
        ]),
      },
    ],
  };
}
export async function makeFile(r: Report, kind: "pdf" | "xlsx") {
  if (kind === "xlsx") {
    const { default: write } =
      await import("write-excel-file/universal-single-thread");
    return write(
      r.sections.map(({ sheet, headers, rows }) => ({
        sheet,
        columns: headers.map(() => ({ width: 30 })),
        data: [
          headers.map((value) => ({
            value,
            fontWeight: "bold" as const,
            color: "#FFFFFF",
            backgroundColor: "#08796B",
          })),
          ...rows.map((row) =>
            row.map((value) =>
              typeof value === "number"
                ? { value, format: '"Rp" #,##0' }
                : { value: String(value ?? ""), wrap: true },
            ),
          ),
        ],
      })),
    ).toBlob();
  }
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const doc = new jsPDF({ unit: "mm", compress: true });
  let y = 29;
  for (const section of r.sections) {
    if (!section.rows.length) continue;
    if (y > 251) {
      doc.addPage();
      y = 29;
    }
    doc
      .setTextColor("#173731")
      .setFontSize(13)
      .setFont("helvetica", "bold")
      .text(section.sheet, 14, y);
    autoTable(doc, {
      startY: y + 4,
      margin: { top: 26, bottom: 18 },
      head: [section.headers],
      body: section.rows.map((row) =>
        row.map((v) =>
          typeof v === "number" ? "Rp " + v.toLocaleString("id-ID") : v,
        ),
      ),
      styles: { fontSize: 9, cellPadding: 2.5, overflow: "linebreak" },
      headStyles: { fillColor: "#08796B" },
      alternateRowStyles: { fillColor: "#F1F9F6" },
      rowPageBreak: "avoid",
      didParseCell: (cell) => {
        if (
          cell.section === "body" &&
          typeof section.rows[cell.row.index]?.[cell.column.index] === "number"
        )
          cell.cell.styles.halign = "right";
      },
    });
    y =
      (doc as typeof doc & { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 11;
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc
      .setPage(i)
      .setTextColor("#08796B")
      .setFontSize(12)
      .setFont("helvetica", "bold")
      .text("LUNAS", 14, 15);
    doc
      .setFontSize(9)
      .setFont("helvetica", "normal")
      .text(r.title.replace(/\s+/g, " ").slice(0, 65), 36, 15, {
        maxWidth: 155,
      });
    doc.text(i + " / " + doc.getNumberOfPages(), 195, 288, { align: "right" });
  }
  return doc.output("blob");
}
