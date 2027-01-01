"use client";
import { Picker } from "@/components/People";
import { useRef, useState } from "react";
import { prepareOcrImage } from "@/features/scan/lib/prepareOcrImage";
import { ScanOptions, ScanTitle } from "@/features/home/components/ScanOptions";
import home from "@/features/home/components/HomeScreen.module.css";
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
    { name: string; unitPrice: number; quantity: number; who: boolean[] }[]
  >([]);
  const source = useRef<HTMLDialogElement>(null),
    gallery = useRef<HTMLInputElement>(null);
  const scan = method === "scan",
    name = scan ? scanName : manualName,
    total = scan ? scanTotal : manualTotal;
  const items = scan ? rows.map(({ name, unitPrice, quantity, who }) => ({
    name, amount: Math.round(unitPrice * quantity), who,
  })) : [];
  const subtotal = items.reduce((a, t) => a + t.amount, 0);
  const fees = receipt && scan ? computeReceipt(receipt, subtotal) : null;
  const remaining = total - amounts.reduce((a, b) => a + b, 0);
  const valid =
    total > 0 && total <= 1e12 &&
    !!name.trim() &&
    (scan
      ? items.length > 0 &&
        items.every((t) => t.name.trim() && t.amount > 0 && t.amount <= 1e12 && t.who.some(Boolean))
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
    if (t.amount > 0 && t.amount <= 1e12 && t.who.some(Boolean))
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
        unitPrice: t.unitPrice,
        quantity: t.quantity,
        who: who(),
      }));
      const check = computeReceipt(
        d,
        next.reduce((a, t) => a + Math.round(t.unitPrice * t.quantity), 0),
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
      <dialog className={s.source + " " + home.scanSourceModal} ref={source}
        aria-labelledby="group-scan-title" onClick={e => {
          if (e.target === e.currentTarget) source.current?.close();
        }}>
        <div>
          <button type="button" className={home.scanSourceClose} aria-label="Tutup"
            onClick={() => source.current?.close()}>×</button>
          <ScanTitle />
          <h2 id="group-scan-title">Pilih sumber struk</h2>
          <ScanOptions
            camera={() => { source.current?.close(); open(true); }}
            gallery={() => gallery.current?.click()}
          />
          <button type="button" className={home.scanSourceCancel}
            onClick={() => source.current?.close()}>Kembali ke pengeluaran</button>
        </div>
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
          {!scan && <label>Nominal<Money value={total} set={sum} /></label>}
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
              <section className={s.scanSection}>
                <div className={s.line}>
                  <h3>Item Struk</h3>
                  <button type="button" className={s.addItem} disabled={rows.length >= 100}
                    onClick={() => set([...rows, { name: "", unitPrice: 0, quantity: 1, who: who() }])}>
                    + Tambah Item
                  </button>
                </div>
                <div className="pick-inline split-actions">
                  <button type="button" onClick={() => set(rows.map(t => ({ ...t, who: who(true) })))}>
                    Bagi rata
                  </button>
                  <button type="button" onClick={() => set(rows.map(t => ({ ...t, who: who() })))}>
                    Kosongkan
                  </button>
                </div>
                {rows.map((t, i) => {
                  const patch = (v: Partial<typeof t>) =>
                    set(rows.map((x, k) => i === k ? { ...x, ...v } : x));
                  return (
                    <section className={s.item} key={i}>
                      <label>Nama Item
                        <input required maxLength={100} value={t.name}
                          onChange={e => patch({ name: e.target.value })} />
                      </label>
                      <div className={s.priceRow}>
                        <label>Harga Satuan
                          <Money value={t.unitPrice} set={unitPrice => patch({ unitPrice })} />
                        </label>
                        <label>Jumlah
                          <input type="number" min={1} step={1} required inputMode="numeric"
                            value={t.quantity || ""} onChange={e => {
                              const quantity = Number(e.target.value);
                              if (Number.isSafeInteger(quantity) && quantity >= 0 && quantity <= 1e12)
                                patch({ quantity });
                            }} />
                        </label>
                      </div>
                      <div className={s.itemBottom}>
                        <div>Subtotal<strong>{currency(items[i].amount)}</strong></div>
                        <button type="button" onClick={() => set(rows.filter((_, k) => k !== i))}>Hapus</button>
                      </div>
                      {chips(t.who, who => patch({ who }), t.name)}
                    </section>
                  );
                })}
                {rows.some(t => !t.who.some(Boolean)) && <small>Pilih anggota untuk setiap item.</small>}
                <button type="button" onClick={() => source.current?.showModal()}>Ganti struk</button>
              </section>
              <section className={s.scanSection}>
                <h3>Biaya tambahan &amp; diskon</h3>
                {(["tax", "serviceCharge", "discount"] as const).map((key, i) => {
                  if (key === "tax" && receipt.taxTreatment === "included")
                    return <p key={key}>Pajak sudah termasuk dalam harga item.</p>;
                  return (
                    <label key={key}>
                      {["Pajak", "Service charge", "Diskon"][i]}
                      <Money optional value={[fees.tax, fees.service, fees.discount][i]}
                        set={value => setReceipt({ ...receipt, [key]: { mode: "fixed", value } })} />
                    </label>
                  );
                })}
              </section>
              <section className={s.scanSection}>
                <h3>Ringkasan tagihan</h3>
                <div className={s.line}>Subtotal item <b>{currency(subtotal)}</b></div>
                {fees.tax > 0 && <div className={s.line}>Pajak <b>{currency(fees.tax)}</b></div>}
                {fees.service > 0 && <div className={s.line}>Service charge <b>{currency(fees.service)}</b></div>}
                {fees.discount > 0 && <div className={s.line}>Diskon <b>−{currency(fees.discount)}</b></div>}
                <div className={s.line}>Total tagihan <b>{currency(fees.expected)}</b></div>
                {receipt.total == null ? <p role="status">Total struk tidak terbaca. Cek item dan biaya.</p> :
                  receipt.total === fees.expected ? <p className="scan-match" role="status">Total sesuai dengan struk.</p> :
                  <p className="scan-warning" role="alert">
                    Selisih {currency(Math.abs(fees.expected - receipt.total))}. Cek lagi item, pajak, layanan, dan diskon.
                  </p>}
                {(receipt.aiNotes || receipt.notes) && (
                  <aside className={s.audit}><strong>Catatan</strong><p>{receipt.aiNotes || receipt.notes}</p></aside>
                )}
                <label>Nominal yang dibagi<Money value={total} set={setTotal} /></label>
                {total !== fees.expected && (
                  <div className={s.difference}>
                    <p>Selisih nominal dibagi proporsional.</p>
                    {fees.expected > 0 && fees.expected <= 1e12 && (
                      <button type="button" onClick={() => setTotal(fees.expected)}>Gunakan total tagihan</button>
                    )}
                  </div>
                )}
              </section>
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
