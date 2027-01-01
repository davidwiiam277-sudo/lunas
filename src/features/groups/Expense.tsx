"use client";
import { Picker } from "@/components/People";
import { useRef, useState } from "react";
import { prepareOcrImage } from "@/features/scan/lib/prepareOcrImage";
import Camera from "@/features/home/components/CameraCaptureModal";
import { split } from "./ledger.js";
import { currency, type Group } from "./model";
import { computeReceipt, type Scan } from "./receipt";
import s from "./Groups.module.css";

function Money({
  value,
  set,
  optional = false,
}: {
  value: number;
  set: (n: number) => void;
  optional?: boolean;
}) {
  return (
    <span className="rupiah">
      <span>Rp</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={!optional}
        placeholder="0"
        value={value ? value.toLocaleString("id-ID") : ""}
        onChange={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ""));
          if (n <= 1e12) set(n);
        }}
      />
    </span>
  );
}
type Method = "equal" | "nominal" | "scan";
export default function Expense({
  g,
  me,
  act,
}: {
  g: Group;
  me: number;
  act: (body: Record<string, unknown>) => void;
}) {
  const today = new Date().toLocaleDateString("sv-SE");
  const inPeriod = (day: string) => !g.end || (day >= g.start && day <= g.end);
  const who = (on = false) => g.people.map(() => on);
  const [camera, open] = useState(false),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const [method, choose] = useState<Method>("equal"),
    [amounts, allocate] = useState(() => g.people.map(() => 0));
  const [participants, pick] = useState(() => who(true));
  const [manualName, title] = useState(""),
    [manualTotal, sum] = useState(0);
  const [receipt, setReceipt] = useState<Scan | null>(null),
    [scanName, rename] = useState(""),
    [scanTotal, setTotal] = useState(0);
  const [date, changeDate] = useState(inPeriod(today) ? today : g.start),
    [by, payer] = useState(me);
  const [rows, set] = useState<
    { name: string; amount: number; who: boolean[] }[]
  >([]);
  const source = useRef<HTMLDialogElement>(null),
    gallery = useRef<HTMLInputElement>(null);
  const scan = method === "scan",
    name = scan ? scanName : manualName,
    total = scan ? scanTotal : manualTotal;
  const items = scan ? rows : [];
  const subtotal = items.reduce((a, t) => a + t.amount, 0);
  const fees = receipt && scan ? computeReceipt(receipt, subtotal) : null;
  const remaining = total - amounts.reduce((a, b) => a + b, 0);
  const valid =
    total > 0 &&
    !!name.trim() &&
    (scan
      ? items.length > 0 &&
        items.every((t) => t.name.trim() && t.amount > 0 && t.who.some(Boolean))
      : method === "nominal"
        ? remaining === 0
        : participants.some(Boolean));
  const weights =
    method === "nominal"
      ? amounts
      : scan
        ? g.people.map(() => 0)
        : participants.map(Number);
  for (const t of items)
    if (t.amount > 0 && t.who.some(Boolean))
      split(t.amount, t.who.map(Number)).forEach(
        (x: number, i: number) => (weights[i] += x),
      );
  async function read(file: File) {
    open(false);
    source.current?.close();
    lock(true);
    fail("");
    try {
      const f = new FormData();
      f.append("file", await prepareOcrImage(file));
      const res = await fetch("/api/ocr", { method: "POST", body: f }),
        json = await res.json();
      const d: Scan = json.data?.parsedReceipt;
      if (!res.ok || !d)
        throw Error(
          json.error?.message || "Struk tidak terbaca. Coba foto lagi.",
        );
      if (!d.items?.length || d.items.length > 100)
        throw Error("Struk harus berisi 1–100 item.");
      const next = d.items.map((t) => ({
        name: t.name.slice(0, 100),
        amount: Math.round(t.unitPrice * t.quantity),
        who: who(),
      }));
      const check = computeReceipt(
        d,
        next.reduce((a, t) => a + t.amount, 0),
      );
      if (!Number.isSafeInteger(check.expected))
        throw Error("Nominal struk tidak terbaca.");
      setReceipt(d);
      set(next);
      choose("scan");
      rename((d.merchant || "").slice(0, 60));
      setTotal(Math.max(0, Math.round(d.total ?? check.expected)));
      if (d.date && inPeriod(d.date)) changeDate(d.date);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Scan gagal. Coba lagi.");
    } finally {
      lock(false);
    }
  }
  function chips(
    values: boolean[],
    save: (v: boolean[]) => void,
    label = name,
  ) {
    return (
      <Picker
        title={label}
        people={g.people.map((name, i) => ({ name, id: String(i) }))}
        selected={values.flatMap((v, i) => (v ? [String(i)] : []))}
        save={(ids) => save(values.map((_, i) => ids.includes(String(i))))}
      />
    );
  }
  const equal = items.length > 0 && items.every((t) => t.who.every(Boolean));
  return (
    <>
      {camera && <Camera onClose={() => open(false)} onCapture={read} />}
      <dialog className={s.source} ref={source} aria-label="Pilih sumber struk">
        <button
          type="button"
          aria-label="Tutup"
          onClick={() => source.current?.close()}
        >
          ×
        </button>
        <small>SCAN STRUK</small>
        <h2>Pilih sumber struk</h2>
        <button
          type="button"
          onClick={() => {
            source.current?.close();
            open(true);
          }}
        >
          Ambil foto
        </button>
        <button type="button" onClick={() => gallery.current?.click()}>
          Pilih dari galeri
        </button>
        <input
          ref={gallery}
          hidden
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void read(f);
          }}
        />
      </dialog>
      {busy ? (
        <div className={s.scanning} role="status">
          Membaca struk dan memeriksa total…
        </div>
      ) : (
        <form
          className={s.expense}
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid || busy) return;
            act({
              action: "expense",
              method,
              name: name.trim(),
              amount: total,
              date,
              by,
              weights,
              items: scan ? items : undefined,
            });
          }}
        >
          {error && (
            <p className="scan-warning" role="alert">
              {error}
            </p>
          )}
          <label>
            Nama pengeluaran
            <input
              maxLength={60}
              required
              placeholder="Misalnya, Makan malam"
              value={name}
              onChange={(e) => (scan ? rename : title)(e.target.value)}
            />
          </label>
          <label>
            Nominal
            <Money value={total} set={scan ? setTotal : sum} />
          </label>
          <div className={s.pair}>
            <label>
              Tanggal
              <input
                type="date"
                min={g.start}
                max={g.end}
                required
                value={date}
                onChange={(e) => changeDate(e.target.value)}
              />
            </label>
            <label>
              Dibayar oleh
              <select value={by} onChange={(e) => payer(+e.target.value)}>
                {g.people.map(
                  (n, i) =>
                    (me === 0 || me === i) && (
                      <option key={i} value={i}>
                        {n}
                      </option>
                    ),
                )}
              </select>
            </label>
          </div>
          <div>
            <strong>Metode pembagian</strong>
            <div className={s.methods}>
              {(["equal", "nominal", "scan"] as const).map((m, i) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  onClick={() => {
                    fail("");
                    if (m === "scan" && !receipt) source.current?.showModal();
                    else choose(m);
                  }}
                >
                  {["Bagi rata", "Nominal", "Scan struk"][i]}
                </button>
              ))}
            </div>
          </div>
          {method === "equal" && (
            <>
              <strong>Bagi rata dengan</strong>
              {chips(participants, pick)}
            </>
          )}
          {method === "nominal" && (
            <>
              {g.people.map((p, i) => (
                <label key={i}>
                  {p}
                  <Money
                    optional
                    value={amounts[i]}
                    set={(v) =>
                      allocate(amounts.map((x, k) => (k === i ? v : x)))
                    }
                  />
                </label>
              ))}
              <p role="status" className={remaining ? "scan-warning" : s.match}>
                {remaining
                  ? (remaining > 0 ? "Sisa " : "Kelebihan ") +
                    currency(Math.abs(remaining))
                  : total
                    ? "Pembagian sesuai total"
                    : "Isi nominal pengeluaran."}
              </p>
            </>
          )}
          {scan && receipt && fees && (
            <>
              <div className={s.line}>
                <strong>Hasil scan</strong>
                <button
                  type="button"
                  onClick={() => source.current?.showModal()}
                >
                  Ganti struk
                </button>
              </div>
              <div className={s.audit}>
                Subtotal {currency(subtotal)} · Pajak{" "}
                {receipt.taxTreatment === "included"
                  ? "termasuk"
                  : currency(fees.tax)}{" "}
                · Servis {currency(fees.service)} · Diskon{" "}
                {currency(fees.discount)}
                <div>
                  Total hitung <b>{currency(fees.expected)}</b>
                </div>
                <div>
                  Total struk{" "}
                  <b>
                    {receipt.total == null
                      ? "Tidak terbaca"
                      : currency(receipt.total)}
                  </b>
                </div>
              </div>
              {(receipt.aiNotes ||
                receipt.notes ||
                receipt.total !== fees.expected ||
                total !== fees.expected) && (
                <aside className="scan-warning" role="status">
                  <strong>Catatan AI</strong>
                  <p>{receipt.aiNotes || receipt.notes}</p>
                  {receipt.total == null
                    ? "Total struk tidak terbaca. Periksa nominal."
                    : receipt.total !== fees.expected && (
                        <p>
                          Selisih{" "}
                          {currency(Math.abs(fees.expected - receipt.total))}.
                          Periksa item dan biaya sebelum menyimpan.
                        </p>
                      )}
                  {total !== fees.expected && (
                    <p>
                      Nominal yang dibagi {currency(total)}. Selisih dibagi
                      proporsional.
                    </p>
                  )}
                </aside>
              )}
              <div className={s.line}>
                <strong>Peserta per item</strong>
                <button
                  type="button"
                  onClick={() =>
                    set(rows.map((t) => ({ ...t, who: who(!equal) })))
                  }
                >
                  {equal ? "Kosongkan" : "Bagi sama rata"}
                </button>
              </div>
              {items.map((t, i) => {
                const patch = (v: Partial<typeof t>) =>
                  set(rows.map((x, k) => (i === k ? { ...x, ...v } : x)));
                return (
                  <section className={s.item} key={i}>
                    <div className={s.line}>
                      <b>Item {i + 1}</b>
                      <button
                        type="button"
                        onClick={() => set(rows.filter((_, k) => k !== i))}
                      >
                        Hapus
                      </button>
                    </div>
                    <input
                      aria-label={"Nama item " + (i + 1)}
                      required
                      maxLength={100}
                      value={t.name}
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                    <label>
                      Total item
                      <Money
                        value={t.amount}
                        set={(amount) => patch({ amount })}
                      />
                    </label>
                    {chips(t.who, (v) => patch({ who: v }), t.name)}
                  </section>
                );
              })}
              <button
                type="button"
                disabled={items.length >= 100}
                onClick={() =>
                  set([...rows, { name: "", amount: 0, who: who() }])
                }
              >
                + Tambah item
              </button>
              {items.some((t) => !t.who.some(Boolean)) && (
                <p>Pilih peserta untuk setiap item.</p>
              )}
            </>
          )}
          {valid &&
            method !== "nominal" &&
            split(total, equal ? who(true).map(Number) : weights).map(
              (v: number, i: number) => (
                <div className={s.line} key={i}>
                  {g.people[i]}
                  <b>{v ? currency(v) : "Rp -"}</b>
                </div>
              ),
            )}
          <button className={s.save} disabled={!valid}>
            Simpan pengeluaran
          </button>
        </form>
      )}
    </>
  );
}
