"use client";
import { Skeleton } from "@/components/layout/Surface";
import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { seen, mark } from "@/features/activity/read";
import InstallPopup from "@/components/pwa/PwaInstallBanner";
import Invite from "./Invite";
import AppNavigation from "@/components/layout/AppNavigation";
import layout from "@/features/history/components/HistoryScreen.module.css";
import { balance, currency, type Snapshot, type RecordRow } from "./model";
import s from "./Groups.module.css";

const api = "/api/organizer/groups";
const when = (date: string) =>
  new Date(date).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const today = () => new Date().toLocaleDateString("sv-SE");
const stages = { active: "Aktif", settlement: "Pelunasan", done: "Lunas" };
type Open = (id: string) => void;
function useGroups() {
  const [data, set] = useState<Snapshot>();
  const [error, fail] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const token = ++generation.current;
    try {
      const response = await fetch(api, { cache: "no-store" });
      if (!response.ok) throw Error();
      const snapshot = await response.json();
      if (generation.current === token) {
        set(snapshot);
        fail("");
      }
    } catch {
      if (generation.current === token)
        fail("Data grup tidak tersedia. Periksa koneksi dan coba lagi.");
    }
  }, []);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void load();
    };
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 30000);
    window.addEventListener("lunas:refresh", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("lunas:refresh", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);
  const status = error ? (
    <p role="alert">
      {error} <button onClick={load}>Coba lagi</button>
    </p>
  ) : !data ? (
    <Skeleton rows={2} />
  ) : null;
  return { data, load, status };
}
function List({ data, open }: { data: Snapshot; open: Open }) {
  if (!data.groups.length)
    return (
      <p>Belum ada grup. Buat grup atau gunakan kode undangan dari teman.</p>
    );
  return (
    <>
      {data.groups.map(({ id, document: g, updated_at }) => (
        <button className={s.row} key={id} onClick={() => open(id)}>
          <span>
            <strong>{g.name}</strong>
            <small>
              {stages[g.stage]} · {g.people.length} anggota · {when(updated_at)}
            </small>
          </span>
          <b>{currency(balance(g).total)} ›</b>
        </button>
      ))}
    </>
  );
}
export function GroupHistory({ open, query }: { open: Open; query: string }) {
  const { data, status } = useGroups();
  return (
    <div className={s.panel}>
      {status}
      {data &&
        data.groups
          .filter((r) => r.document.name.toLowerCase().includes(query))
          .map(({ id, document: g, updated_at }) => {
            const index = g.members.findIndex((m) => m.id === data.me);
            const net = balance(g).rows[index]?.net ?? 0;
            return (
              <button className={s.row} key={id} onClick={() => open(id)}>
                <span>
                  <strong>{g.name}</strong>
                  <small>
                    {g.people.length} anggota · {g.expenses.length} pengeluaran
                    · {when(updated_at)}
                  </small>
                  {net > 0
                    ? "Kamu akan menerima"
                    : net < 0
                      ? "Kamu perlu bayar"
                      : "Saldo kamu impas"}
                </span>
                <b>{currency(Math.abs(net))} ›</b>
              </button>
            );
          })}
      {data &&
        !data.groups.some((r) =>
          r.document.name.toLowerCase().includes(query),
        ) && <p>{query ? "Grup tidak ditemukan." : "Belum ada grup."}</p>}
      <button onClick={() => open("")}>Kelola grup</button>
    </div>
  );
}
type Command = Record<string, unknown>;
async function send(body: Command) {
  const res = await fetch(api, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.message || "Gagal menyimpan. Coba lagi.");
  return result;
}
export function Timeline({ open, bill }: { open: Open; bill: Open }) {
  const { data, status } = useGroups();
  const [limit, more] = useState(6);
  useEffect(() => {
    if (!data) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const ids = entries
          .filter((e) => e.isIntersecting && e.intersectionRatio >= 0.5)
          .map((e) => Number(e.target.getAttribute("data-notice")));
        if (!document.hidden && ids.length) mark(data.me, ids);
      },
      { threshold: 0.5, rootMargin: "0px 0px -68px 0px" },
    );
    document
      .querySelectorAll("[data-notice]")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [data, limit]);
  return (
    <section className={s.panel}>
      {status}
      {data && !data.events.length && <p>Belum ada notifikasi baru.</p>}
      {data?.events.slice(0, limit).map((e) => {
        const group = data.groups.find((r) => r.id === e.group_id);
        return (
          <button
            key={e.id}
            data-notice={e.id}
            className={s.row + (seen(data.me).includes(e.id) ? "" : " unseen")}
            disabled={!group && !e.bill_id}
            onClick={() =>
              group ? open(group.id) : e.bill_id && bill(e.bill_id)
            }
          >
            <span>
              <strong>{e.title}</strong>
              {e.message}
              <small>
                {e.bill_id ? "Split Bill" : "Shared Expenses"} ·{" "}
                {when(e.created_at)}
              </small>
            </span>
            {(group || e.bill_id) && <b>›</b>}
          </button>
        );
      })}
      {data && limit < data.events.length && (
        <button onClick={() => more(limit + 10)}>Lihat lainnya</button>
      )}
    </section>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={s.panel}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}
type Nav = {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
};
export default function Groups({
  initial,
  invite,
  ...nav
}: Nav & { initial: string; invite: string }) {
  const { data, status, load } = useGroups();
  const [created, createdNow] = useState(false);
  const [id, open] = useState(initial);
  const [mode, show] = useState(invite ? "join" : "");
  const [msg, info] = useState("");
  const [busy, lock] = useState(false);
  const row = data?.groups.find((r) => r.id === id);
  const g = row?.document;
  const me = g?.members.findIndex((m) => m.id === data?.me) ?? -1;
  const owner = me === 0;
  const select = (key: string) => {
    open(key);
    show("");
    info("");
    window.scrollTo(0, 0);
  };
  async function act(body: Command) {
    if (busy) return;
    lock(true);
    info("");
    try {
      const result = await send({ ...body, id, revision: row?.revision });
      window.dispatchEvent(new Event("lunas:actions"));
      await load();
      select(result.id || "");
      if (body.action === "create") createdNow(true);
      info(result.message);
    } catch (e) {
      info(e instanceof Error ? e.message : "Gagal menyimpan.");
      await load();
    } finally {
      lock(false);
    }
  }
  return (
    <div className={layout.historyLayout}>
      {created && <InstallPopup afterShare />}
      <AppNavigation activeItem="home" {...nav} />
      <main className={layout.historyMain}>
        <section className={layout.pageHeading}>
          <div>
            {id && (
              <button className={s.back} onClick={() => select("")}>
                ‹ Semua grup
              </button>
            )}
            <h1 style={{ overflowWrap: "anywhere" }}>
              {g?.name || "Shared Expenses"}
            </h1>
            <p>
              {g
                ? stages[g.stage] +
                  " · " +
                  (g.end ? g.start + " – " + g.end : "Tanpa batas waktu")
                : "Catat pengeluaran bersama dan cek siapa yang perlu transfer."}
            </p>
          </div>
        </section>
        {status}
        {msg && (
          <p role="status" className={s.notice}>
            {msg}
          </p>
        )}
        {data && (
          <fieldset className={s.wrap} disabled={busy}>
            {!g ? (
              <>
                <Section title="Grup saya">
                  <div className={s.actions}>
                    <button
                      className={s.primary}
                      onClick={() => show("create")}
                    >
                      + Buat grup
                    </button>
                    <button onClick={() => show("join")}>Gabung grup</button>
                  </div>
                  {mode && (
                    <form
                      key={mode}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void act({
                          ...Object.fromEntries(new FormData(e.currentTarget)),
                          action: mode,
                        });
                      }}
                    >
                      {mode === "create" ? (
                        <>
                          <label>
                            Nama grup
                            <input
                              name="name"
                              required
                              maxLength={60}
                              placeholder="Liburan Bali"
                            />
                          </label>
                          <details>
                            <summary>Periode grup (opsional)</summary>
                            <label>
                              Mulai
                              <input type="date" name="start" />
                            </label>
                            <label>
                              Selesai
                              <input type="date" name="end" />
                            </label>
                          </details>
                        </>
                      ) : (
                        <label>
                          Kode undangan
                          <input
                            name="code"
                            defaultValue={invite}
                            required
                            maxLength={36}
                          />
                        </label>
                      )}
                      <label>
                        Nama kamu di grup
                        <input name="alias" required maxLength={32} />
                      </label>
                      <div className={s.actions}>
                        <button className={s.primary}>
                          {mode === "create"
                            ? "Simpan grup"
                            : "Kirim permintaan"}
                        </button>
                        <button type="button" onClick={() => show("")}>
                          Batal
                        </button>
                      </div>
                    </form>
                  )}
                  <List data={data} open={select} />
                </Section>
              </>
            ) : (
              <>
                <section className={s.total}>
                  Total pengeluaran<strong>{currency(balance(g).total)}</strong>
                  {g.people.length} anggota · {g.expenses.length} transaksi
                </section>
                {owner && g.stage === "active" && (
                  <Section title="Undang anggota">
                    <Invite code={g.invite} name={g.name} />
                    {g.requests.map((r) => (
                      <div key={r.id} className={s.actions}>
                        <strong>{r.name} minta bergabung</strong>
                        <button
                          onClick={() =>
                            act({ action: "approve", target: r.id })
                          }
                        >
                          Terima
                        </button>
                        <button
                          onClick={() => act({ action: "deny", target: r.id })}
                        >
                          Tolak
                        </button>
                      </div>
                    ))}
                  </Section>
                )}
                <Section title="Saldo anggota">
                  {balance(g).rows.map(({ name, net }, i) => (
                    <div className={s.row} key={i}>
                      <span>
                        {name}
                        {i === me ? " (kamu)" : ""}
                      </span>
                      <strong>
                        {net === 0
                          ? "Impas"
                          : (net > 0 ? "Terima " : "Bayar ") +
                            currency(Math.abs(net))}
                      </strong>
                    </div>
                  ))}
                  {owner && g.stage === "active" && g.expenses.length > 0 && (
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            g.end
                              ? "Pelunasan mengunci pengeluaran grup ini. Lanjut?"
                              : "Hitung transfer dari saldo saat ini?",
                          )
                        )
                          void act({ action: "settle" });
                      }}
                    >
                      Mulai pelunasan
                    </button>
                  )}
                </Section>
                {g.due.length > 0 && (
                  <Section title="Pelunasan">
                    {g.due.map((t, index) => (
                      <div className={s.row} key={index}>
                        <span>
                          {g.people[t.from]} → {g.people[t.to]}
                          <strong>{currency(t.amount)}</strong>
                          <small>
                            {t.state === "pending"
                              ? "Menunggu konfirmasi"
                              : "Belum lunas"}
                          </small>
                        </span>
                        {me === t.from && t.state === "unpaid" && (
                          <button
                            onClick={() => act({ action: "report", index })}
                          >
                            Sudah transfer
                          </button>
                        )}
                        {me === t.to && t.state === "pending" && (
                          <div className={s.actions}>
                            <button
                              onClick={() => act({ action: "confirm", index })}
                            >
                              Dana diterima
                            </button>
                            <button
                              onClick={() => act({ action: "reject", index })}
                            >
                              Tolak
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </Section>
                )}
                <Section title="Pengeluaran">
                  {(g.stage === "active" || g.couple) &&
                    (mode === "expense" ? (
                      <Expense
                        key={row.id}
                        row={row}
                        me={me}
                        act={act}
                        cancel={() => show("")}
                      />
                    ) : (
                      <button
                        className={s.primary}
                        onClick={() => show("expense")}
                      >
                        + Tambah pengeluaran
                      </button>
                    ))}
                  {!g.expenses.length && <p>Belum ada pengeluaran.</p>}
                  {g.expenses.map((e) => (
                    <details key={e.id}>
                      <summary>
                        {e.name} · {currency(e.amount)}
                        <small>
                          {e.date} · Dibayar {g.people[e.by]}
                        </small>
                      </summary>
                      {e.parts.map(
                        (part, k) =>
                          part > 0 && (
                            <div key={k} className={s.row}>
                              {g.people[k]}
                              <b>{currency(part)}</b>
                            </div>
                          ),
                      )}
                      {g.stage === "active" && (owner || me === e.author) && (
                        <button
                          onClick={() => {
                            if (
                              window.confirm(
                                "Hapus " + e.name + " dan hitung ulang saldo?",
                              )
                            )
                              void act({ action: "remove", target: e.id });
                          }}
                        >
                          Hapus pengeluaran
                        </button>
                      )}
                    </details>
                  ))}
                </Section>
                {g.payments.length > 0 && (
                  <Section title="Transfer diterima">
                    {g.payments.map((p, k) => (
                      <div className={s.row} key={k}>
                        <span>
                          {g.people[p.from]} → {g.people[p.to]}
                          <small>{p.date && when(p.date)}</small>
                        </span>
                        <strong>{currency(p.amount)}</strong>
                      </div>
                    ))}
                  </Section>
                )}
              </>
            )}
          </fieldset>
        )}
      </main>
    </div>
  );
}
function Expense({
  row,
  me,
  act,
  cancel,
}: {
  row: RecordRow;
  me: number;
  act: (c: Command) => void;
  cancel: () => void;
}) {
  const g = row.document;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        act({
          action: "expense",
          name: f.get("name"),
          amount: Number(f.get("amount")),
          date: f.get("date"),
          by: Number(f.get("by")),
          weights: f.getAll("weight").map(Number),
        });
      }}
    >
      <label>
        Pengeluaran
        <input name="name" required maxLength={60} placeholder="Makan siang" />
      </label>
      <label>
        Nominal (Rp)
        <input
          name="amount"
          type="number"
          min="1"
          max="1000000000000"
          required
          inputMode="numeric"
        />
      </label>
      <label>
        Tanggal
        <input
          name="date"
          type="date"
          required
          min={g.start}
          max={g.end}
          defaultValue={
            g.end && (today() < g.start || today() > g.end) ? g.start : today()
          }
        />
      </label>
      <label>
        Dibayar oleh
        <select name="by" defaultValue={me}>
          {g.people.map(
            (n, k) =>
              (me === 0 || me === k) && (
                <option key={k} value={k}>
                  {n}
                </option>
              ),
          )}
        </select>
      </label>
      <strong>Porsi per anggota</strong>
      <p>
        Isi 1 untuk bagi rata, 0 untuk yang tidak ikut, atau sesuaikan jumlah
        porsinya.
      </p>
      {g.people.map((n, k) => (
        <label className={s.row} key={k}>
          {n}
          <input
            name="weight"
            type="number"
            min="0"
            required
            defaultValue="1"
          />
        </label>
      ))}
      <div className={s.actions}>
        <button className={s.primary}>Simpan pengeluaran</button>
        <button type="button" onClick={cancel}>
          Batal
        </button>
      </div>
    </form>
  );
}
export function GroupPayments({ open }: { open: Open }) {
  const { data, status } = useGroups();
  const rows = data?.groups.flatMap(({ id, document: g }) => {
    const i = g.members.findIndex((m) => m.id === data.me);
    return g.due
      .filter((t) => t.from === i || t.to === i)
      .map((t, k) => (
        <button key={id + k} className={s.row} onClick={() => open(id)}>
          <span>
            <strong>{g.name}</strong>
            {g.people[t.from]} → {g.people[t.to]}
            <small>
              {t.state === "pending" ? "Menunggu konfirmasi" : "Belum lunas"}
            </small>
          </span>
          <b>{currency(t.amount)} ›</b>
        </button>
      ));
  });
  return (
    <section className={s.panel}>
      <h2>Grup</h2>
      {status}
      {rows}
      {rows?.length === 0 && <p>Tidak ada transfer grup tertunda.</p>}
    </section>
  );
}
