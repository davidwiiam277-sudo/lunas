"use client";
import {Picker} from "@/components/People"
import { useState } from "react";
import { prepareOcrImage } from "@/features/scan/lib/prepareOcrImage";
import Camera from "@/features/home/components/CameraCaptureModal";
import { split } from "./ledger.js";
import { currency, type Group } from "./model";
import s from "./Groups.module.css";
export default function Expense({
  g,
  me,
  act,
}: {
  g: Group;
  me: number;
  act: (body: Record<string, unknown>) => void;
}) {
  const all = () => g.people.map(() => true);
  const blank = () => ({ name: "", amount: 0, who: all() });
  const [camera, open] = useState(false),
    [method, setMethod] = useState(0),
    [amounts, allocate] = useState(()=>g.people.map(()=>0)),
    [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [name, title] = useState(""),
    [total, sum] = useState(0),
    [draftItems, set] = useState<ReturnType<typeof blank>[]>([]),
    [participants, pick] = useState(all());
  const scan = method === 2;
  const items = scan ? draftItems : [];
  const remaining = total - amounts.reduce((a,b)=>a+b,0);
  const today = new Date().toLocaleDateString("sv-SE");
  async function read(file: File) {
    open(false);
    if (items.length && !confirm("Ganti rincian dengan hasil scan?")) return;
    lock(true);
    fail("");
    try {
      const f = new FormData();
      f.append("file", await prepareOcrImage(file));
      const r = await fetch("/api/ocr", { method: "POST", body: f });
      const json = await r.json(),
        d = json.data?.parsedReceipt;
      if (!r.ok || !d)
        throw Error(json.error?.message || "Struk tidak terbaca.");
      if (d.items.length > 100)
        throw Error("Maksimal 100 item per pengeluaran.");
      const rows = d.items.map(
        (t: { name: string; unitPrice: number; quantity: number }) => ({
          name: t.name.slice(0, 100),
          amount: Math.round(t.unitPrice * t.quantity),
          who: all(),
        }),
      );
      set(rows);if(d.notes)fail(String(d.notes));
      title((d.merchant || "Belanja").slice(0, 60));
      sum(Math.round(d.total || 0));
    } catch (e) {
      fail(e instanceof Error ? e.message : "Coba input manual.");
    } finally {
      lock(false);
    }
  }
  const weights = method===1 ? amounts : items.length
    ? g.people.map(() => 0)
    : participants.map(Number);
  for (const t of items)
    if (t.amount > 0 && Number.isSafeInteger(t.amount) && t.who.some(Boolean))
      split(t.amount, t.who.map(Number)).forEach(
        (x: number, i: number) => (weights[i] += x),
      );
  const subtotal = items.reduce((a, t) => a + t.amount, 0);
function chips(who:boolean[],change:(next:boolean[])=>void,label=name){return <Picker title={label} people={g.people.map((name,i)=>({name,id:String(i)}))} selected={who.flatMap((v,i)=>v?[String(i)]:[])} save={a=>change(who.map((_,i)=>a.includes(String(i))))}/>}
  return (
    <>
      {camera && <Camera onClose={() => open(false)} onCapture={read} />}
      <form
        className={s.panel}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if(method===1 && remaining!==0){fail("Jumlah pembagian harus sama dengan total akhir.");return}
          if(scan && !items.length){fail("Scan struk atau tambahkan item.");return}
          if (
            items.some((t) => !t.who.some(Boolean)) ||
            !weights.some(Boolean)
          ) {
            fail("Pilih peserta untuk setiap pengeluaran.");
            return;
          }
          const f = new FormData(e.currentTarget);
          act({
            action: "expense",
            name,
            amount: total,
            date: f.get("date"),
            by: Number(f.get("by")),
            weights,
            items: items.length ? items : undefined,
          });
        }}
      >
        <strong>Metode pembagian</strong>
        <div className="lunas-tabs expense-method">
          {["Bagi rata", "Nominal", "Scan struk"].map((t, i) => (
            <button
              type="button"
              key={t}
              disabled={busy}
              aria-pressed={method === i}
              onClick={() => {
                setMethod(i);
                fail("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {scan && (
          <>
            <button type="button" disabled={busy} onClick={() => open(true)}>
              Ambil foto
            </button>
            <label>
              Pilih dari galeri
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void read(f);
                  e.target.value = "";
                }}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <p role="status">Membaca struk…</p>
        ) : (
          <>
            <label>
              Pengeluaran
              <input
                required
                name="name"
                value={name}
                maxLength={60}
                onChange={(e) => title(e.target.value)}
                placeholder="Makan siang"
              />
            </label>
            <label>
              Total akhir<span className="rupiah"><span>Rp</span>
              <input
                name="amount" placeholder="0"
                type="number"
                inputMode="numeric"
                required
                min="1"
                max="1000000000000"
                value={total || ""}
                onChange={(e) => {sum(Number(e.target.value));fail("")}}
              /></span>
            </label>
            <label>
              Tanggal
              <input
                type="date"
                name="date"
                min={g.start}
                max={g.end}
                required
                defaultValue={
                  g.end && (today < g.start || today > g.end) ? g.start : today
                }
              />
            </label>
            <label>
              Dibayar oleh
              <select name="by" defaultValue={me}>
                {g.people.map(
                  (n, i) =>
                    (me === 0 || i === me) && (
                      <option key={i} value={i}>
                        {n}
                      </option>
                    ),
                )}
              </select>
            </label>
            {method===0 && <><strong>Bagi rata dengan</strong>{chips(participants, pick)}</>}
            {method===1 && <>
              {g.people.map((person,i)=><label key={i}>{person}
                <span className="rupiah"><span>Rp</span><input type="number" min="0" max="1000000000000" inputMode="numeric" placeholder="0" value={amounts[i]||""} onChange={e=>{
                  allocate(amounts.map((x,k)=>i===k?Number(e.target.value):x));fail("")
                }}/></span>
              </label>)}
              <p role="status">{remaining===0?"Pembagian sesuai total":(remaining>0?"Sisa ":"Kelebihan ")+currency(Math.abs(remaining))}</p>
            </>}
            {scan && <><strong>Bagi per item</strong>
            {items.map((t, i) => {
              const patch = (v: Partial<typeof t>) =>
                set(items.map((x, j) => (i === j ? { ...x, ...v } : x)));
              return (
                <section key={i} className={s.wrap}>
                  <label>
                    Item {i + 1}
                    <input
                      required
                      maxLength={100}
                      value={t.name}
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    Total item<span className="rupiah"><span>Rp</span>
                    <input
                      required
                      min="1"
                      max="1000000000000"
                      type="number"
                      placeholder="0" inputMode="numeric" value={t.amount || ""}
                      onChange={(e) =>
                        patch({ amount: Number(e.target.value) })
                      }
                    /></span>
                  </label>
                  {chips(t.who, (who) => patch({ who }),t.name)}
                  <button
                    type="button"
                    onClick={() => set(items.filter((_, j) => j !== i))}
                  >
                    Hapus item
                  </button>
                </section>
              );
            })}
            <button
              type="button"
              disabled={items.length >= 100}
              onClick={() => set([...items, blank()])}
            >
              + Tambah item
            </button>
            {items.length > 0 && (
              <p>
                Subtotal {currency(subtotal)}. Selisih dengan total akhir dibagi
                proporsional. Cek pajak dan diskon sebelum simpan.
              </p>
            )}
            </>}
            {method!==1 && total > 0 &&
              Number.isSafeInteger(total) &&
              weights.some(Boolean) &&
              split(total, weights).map((x: number, i: number) => (
                <div className={s.row} key={i}>
                  {g.people[i]} <strong>{x ? currency(x) : "Rp -"}</strong>
                </div>
              ))}
            <button className={s.primary}>Simpan pengeluaran</button>
          </>
        )}
      </form>
    </>
  );
}
