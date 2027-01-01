"use client";
import { Names } from "@/components/People";
import { Heading, Skeleton } from "@/components/layout/Surface";
import {
  Fragment,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { seen, mark } from "@/features/activity/read";
import { askSupport } from "@/features/reports/Support";
import Export from "@/features/reports/Export";
import { groupReport } from "@/features/reports/report";
import { Icon, category, periodLabel, shortDate } from "./GroupVisuals";
import Expense from "./Expense";
import Invite from "./Invite";
import { settle } from "./ledger.js";
import AppNavigation from "@/components/layout/AppNavigation";
import layout from "@/features/history/components/HistoryScreen.module.css";
import { canDeleteGroup, isClosed, visibleTransfers, balance, currency, type Group, type Snapshot } from "./model";
import s from "./Groups.module.css";
import payment from "../activity/components/ActivityScreen.module.css";

const api = "/api/organizer/groups";
const when = (date: string) =>
  new Date(date).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const today = () => new Date().toLocaleDateString("sv-SE");
const stages = { active: "Aktif", settlement: "Pelunasan", done: "Lunas" };
type Open = (id: string) => void;
type TransferAction = "recordPayment" | "report" | "confirm" | "reject";

function transferActions(g: Group, me: number, t: Group["due"][number]): TransferAction[] {
  const owner = me === 0;
  if (t.state === "pending")
    return me === t.to || (owner && g.members[t.to].vacant) ? ["confirm", "reject"] : [];
  if (t.state !== "unpaid") return [];
  if (owner && (g.members[t.from].vacant || g.members[t.to].vacant)) return ["recordPayment"];
  return me === t.from ? ["report"] : [];
}

export function useGroups(enabled = true) {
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
    if (!enabled) return;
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
  }, [load, enabled]);
  const status = error ? (
    <p role="alert">
      {error} <button onClick={load}>Coba lagi</button>
    </p>
  ) : !data ? (
    <Skeleton rows={2} />
  ) : null;
  return { data, load, status, error };
}
function GroupList({data, open, show, load}: {
  data: Snapshot; open: Open; show: (mode: string) => void; load: () => Promise<void>;
}) {
  const [selecting, select] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const eligible = data.groups.filter(({document: g}) =>
    canDeleteGroup(g, data.me));
  const chosen = eligible.filter(row => ids.includes(row.id));
  const all = eligible.length > 0 && chosen.length === eligible.length;
  async function removeSelected() {
    if (busy || !chosen.length || !window.confirm(
      "Hapus " + chosen.length + " grup lunas untuk semua anggota? Riwayat grup ini tidak akan bisa diakses lagi."
    )) return;
    lock(true);
    fail("");
    const failed: string[] = [];
    try {
      for (const row of chosen) {
        try {
          await send({ id: row.id, revision: row.revision, action: "deleteCompleted" });
        } catch { failed.push(row.id); }
      }
      setIds(failed);
      select(failed.length > 0);
      if (failed.length) fail(failed.length + " grup gagal dihapus. Periksa statusnya dan coba lagi.");
      window.dispatchEvent(new Event("lunas:actions"));
      await load();
    } finally { lock(false); }
  }
  return (
    <>
      <div className={layout.listHead}>
        <Heading title="Grup Saya" description="" />
        {(selecting || eligible.length > 0) &&
          <button className="select-history" disabled={busy} onClick={() => {
            select(!selecting); setIds([]); fail("");
          }}>{selecting ? "Batal" : "Pilih"}</button>}
      </div>
      {selecting && <div className={layout.manage}>
        <button disabled={busy || !eligible.length} onClick={() => setIds(all ? [] : eligible.map(r => r.id))}>
          {all ? "Batal pilih semua" : "Pilih semua"}
        </button>
        <button disabled={busy || !chosen.length} onClick={removeSelected}>
          {busy ? "Menghapus…" : "Hapus (" + chosen.length + ")"}
        </button>
      </div>}
      {error && <p role="alert" className={s.warning}>{error}</p>}
      {!data.groups.length && <p className={s.emptyGroup}>Belum ada grup.</p>}
      <div className={layout.list}>
        {data.groups.map(({id, document:g, updated_at}) => {
          const pick = eligible.some(r => r.id === id);
          const selected = pick && ids.includes(id);
          const summary = balance(g);
          const mine = summary.rows[g.members.findIndex(m => m.id === data.me)];
          return (
            <button type="button" key={id} className={layout.entry + " " + s.groupEntry}
              data-stage={g.stage} disabled={busy || (selecting && !pick)}
              aria-pressed={selecting && pick ? selected : undefined}
              onClick={() => selecting ? setIds(old => selected ? old.filter(x => x !== id) : [...old, id]) : open(id)}>
              <span className={layout.mark}><Icon name="people" /></span>
              <span className={layout.info}>
                <strong>{g.name}</strong>
                <span className={s.groupMeta}>
                  <span className={s.badge} data-stage={g.stage}>{stages[g.stage]}</span>
                  <small>{g.people.length} anggota · {g.expenses.length} pengeluaran</small>
                </span>
                {mine?.net !== 0 && mine && <small>
                  {mine.net < 0 ? "Kamu bayar " : "Kamu terima "}{currency(Math.abs(mine.net))}
                </small>}
                <small>{when(updated_at)}</small>
              </span>
              <b>{currency(summary.total)}</b>
              {selecting ? pick && <span className={layout.check} aria-hidden="true">{selected && "✓"}</span> :
                <Icon name="next" />}
            </button>
          );
        })}
      </div>
      {!selecting && <div className={s.groupButtons}>
        <button onClick={() => show("create")}><Icon name="plus" /> Buat grup</button>
        <button onClick={() => show("join")}><Icon name="people" /> Gabung grup</button>
      </div>}
    </>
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
export function Timeline({
  open,
  bill,
  source,
}: {
  open: Open;
  bill: Open;
  source: ReturnType<typeof useGroups>;
}) {
  const { data, status } = source;
  const [limit, more] = useState(6);
  const [readAtOpen] = useState(() => new Map<string, number[]>());
  const old = data ? (readAtOpen.get(data.me) ?? seen(data.me)) : [];
  useEffect(() => {
    if (data && !readAtOpen.has(data.me))
      readAtOpen.set(data.me, seen(data.me));
  }, [data, readAtOpen]);
  const events =
    data?.events
      .slice()
      .sort(
        (a, b) => Number(old.includes(a.id)) - Number(old.includes(b.id)),
      ) ?? [];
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
      {data &&
        events.slice(0, limit).map((e, index) => {
          const group = data.groups.find((r) => r.id === e.group_id);
          return (
            <Fragment key={e.id}>
              {old.includes(e.id) &&
                (!index || !old.includes(events[index - 1].id)) && (
                  <h3 className="older-label">Lainnya</h3>
                )}
              <button
                data-notice={e.id}
                className={s.row + (old.includes(e.id) ? "" : " unseen")}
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
            </Fragment>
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
function Sheet({ title, close, children }: {
  title: string; close: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={s.sheet} aria-label={title}
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className={s.panel}>
        <div className={s.line}>
          <h2>{title}</h2>
          <button type="button" aria-label="Tutup" onClick={close}>×</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function GroupSummary({ group, summary }: { group: Group; summary: ReturnType<typeof balance> }) {
  const period = periodLabel(group.start, group.end);
  const total = "Total pengeluaran " + currency(summary.total);
  const balances = summary.rows.map(({ name, net }) => ({
    name,
    amount: (net > 0 ? "+" : net < 0 ? "−" : "") + currency(Math.abs(net)),
  }));
  const transfers: Pick<Group["due"][number], "from" | "to" | "amount">[] = group.stage === "active" ? settle(group) : group.due;
  const lines = transfers.map(t =>
    group.people[t.from] + " → " + group.people[t.to] + ": " + currency(t.amount)
  );
  if (!lines.length) lines.push("Belum ada");
  const text = [
    group.name, period, total, "",
    ...balances.map(row => row.name + "  " + row.amount),
    "", ...lines,
  ].join("\n");
  const [result, set] = useState("");
  return <>
    <section className={s.shareSummary}>
      <h3>Ringkasan grup</h3>
      <strong>{group.name}</strong>
      <p>{period}</p>
      <b>{total}</b>
      <div className={s.shareBalances}>
        {balances.map(({ name, amount }, i) => (
          <div key={group.members[i].id}>
            <span>{name}</span>
            <b>{amount}</b>
          </div>
        ))}
      </div>
      <div className={s.shareTransfers}>
        {lines.map((line, i) => <div key={i}>{line}</div>)}
      </div>
    </section>
    <button type="button" className={s.primary} onClick={async () => {
      try { await navigator.clipboard.writeText(text); set("Ringkasan disalin."); }
      catch { set("Salin ringkasan di bawah ini secara manual."); }
    }}>Salin ringkasan</button>
    {result && <p role="status">{result}</p>}
    {result.startsWith("Salin ") && <textarea readOnly value={text} onFocus={e=>e.target.select()}/>}
  </>;
}

type Nav = {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
};
export default function Groups({
  initial,
  settlement = false,
  accountName,
  invite,
  ...nav
}: Nav & { settlement?: boolean; accountName: string; initial: string; invite: string }) {
  const { data, status, load } = useGroups();
  const [friends, setFriends] = useState<string[]>([]),
    [pending, type] = useState("");
  const [period, periodSet] = useState("trip");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);

  const [id, open] = useState(initial);
  const [tab, setTab] = useState(settlement ? 3 : 0);
  const [memberId, setMemberId] = useState("");
  const [adding, setAdding] = useState(false);
  const [sharing, share] = useState(false),
    [extras, menu] = useState("");
  const changeTab = (next: number) => {
    setMemberId("");
    setAdding(false);
    setTab(next);
    share(false);
    menu("");
  };

  const [mode, show] = useState(invite ? "join" : "");
  const [msg, info] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    function returnToList() {
      open("");
      setMemberId("");
      setAdding(false);
      setTab(0);
      share(false);
      menu("");
      show("");
      info("");
      setFriends([]);
      type("");
    }
    window.addEventListener("lunas:groups", returnToList);
    return () => window.removeEventListener("lunas:groups", returnToList);
  }, []);
  const row = data?.groups.find((r) => r.id === id);
  const g = row?.document;
  const me = g?.members.findIndex((m) => m.id === data?.me) ?? -1;
  const owner = me === 0;
  const canEdit = me >= 0 && !g?.members[me]?.readOnly;
  const selected = g?.members.find(m => m.id === memberId);
  const manage = owner && g?.stage === "active";
  const summary = g ? balance(g) : null,
    mine = summary?.rows[me];
  const select = (key: string) => {
    if (key !== id) {
      setFriends([]);
      type("");
    }
    if (key !== id) changeTab(0);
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
      setAdding(false);
      setMemberId("");
      select(result.id || "");
      if (["create", "addMember"].includes(String(body.action))) {
        setFriends([]);
        type("");
      }
      if (["settle", "reopen", "correctPayment"].includes(String(body.action))) changeTab(3);
      if (result.settled) askSupport();
      menu("");
      if (body.action === "join") info(result.message);
    } catch (e) {
      info(e instanceof Error ? e.message : "Gagal menyimpan.");
      await load();
    } finally {
      lock(false);
    }
  }
  if (mode === "expense" && g && row && canEdit)
    return (
      <div className={layout.historyLayout}>
        <AppNavigation activeItem="groups" {...nav} />
        <main className={layout.historyMain + " lunas-surface"}>
          <Heading title="Grup Saya" description="" />
          <div className={s.expTitle}>
            <h2>Tambah pengeluaran</h2>
            <button
              aria-label="Tutup"
              disabled={busy}
              onClick={() => select(id)}
            >
              ×
            </button>
          </div>
          {msg && (
            <p role="alert" className={s.warning}>
              {msg}
            </p>
          )}
          <fieldset disabled={busy} className={s.wrap}>
            <Expense key={g.people.length} g={g} me={me} act={act} />
          </fieldset>
        </main>
      </div>
    );
  return (
    <div className={layout.historyLayout}>
      <AppNavigation activeItem="groups" {...nav} />
      <main className={layout.historyMain + " lunas-surface"}>
        {!g && (mode || !data) && <Heading title="Grup Saya" description="" />}
        {!g && !mode && data && <GroupList data={data} open={select} load={load}
          show={next => { info(""); show(next); window.scrollTo(0, 0); }} />}
        {g && (
          <header className={s.groupHead}>
            <button type="button" className="flow-back" onClick={() => select("")}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg>
              <span>Kembali</span>
            </button>
            <div className={s.heading}>
              <h1>{g.name}</h1>
              <span className={s.badge} data-stage={g.stage}>{stages[g.stage]}</span>
            </div>
            <div className={s.meta}>
              <Icon name="calendar" />
              {periodLabel(g.start, g.end)} <span>·</span>{" "}
              <Icon name="people" />
              {g.people.length} anggota
            </div>
            {g.description && <p className={s.description}>{g.description}</p>}
            <div className={s.commands}>
              {summary && (
                <button
                  aria-expanded={sharing}
                  onClick={() => {
                    share(!sharing);
                    menu("");
                  }}
                >
                  <Icon name="share" /> Bagikan
                </button>
              )}
              {canEdit && g.stage === "active" && (
                <button
                  disabled={busy}
                  className={s.add}
                  onClick={() => {
                    info("");
                    show("expense");
                    window.scrollTo(0, 0);
                  }}
                >
                  <Icon name="plus" /> Tambah pengeluaran
                </button>
              )}
              <button
                aria-label="Opsi grup"
                aria-expanded={!!extras}
                onClick={() => {
                  info(""); menu("main");
                  share(false);
                }}
              >
                •••
              </button>
            </div>
            {sharing && summary && (
              <Sheet title="Bagikan grup" close={() => share(false)}>
                {owner && g.invite && <Invite name={g.name} code={g.invite} />}
                <GroupSummary group={g} summary={summary} />
              </Sheet>
            )}
            {extras && summary && (
              <Sheet title={extras === "edit" ? "Ubah informasi grup" :
                extras === "balance" ? "Rincian saldo" : "Opsi grup"}
                close={() => { menu(""); info(""); }}>
                {msg && <p role="alert" className={s.warning}>{msg}</p>}
                {extras === "edit" && owner ? (
                  <form className={s.editGroup} onSubmit={e => {
                    e.preventDefault();
                    const fields = new FormData(e.currentTarget);
                    void act({action:"editGroup", name:fields.get("name"),
                      description:fields.get("description"), start:fields.get("start"), end:fields.get("end")});
                  }}>
                    <label>Nama grup<input name="name" required maxLength={60} defaultValue={g.name} /></label>
                    <label>Deskripsi (opsional)<textarea name="description" maxLength={500} defaultValue={g.description} /></label>
                    <div className={s.periodFields}>
                      <label>Mulai<input type="date" name="start" defaultValue={g.start} /></label>
                      <label>Selesai<input type="date" name="end" defaultValue={g.end} /></label>
                    </div>
                    <div className={s.formActions}>
                      <button type="button" onClick={() => { info(""); menu("main"); }}>Batal</button>
                      <button disabled={busy} className={s.primary}>Simpan</button>
                    </div>
                  </form>
                ) : extras === "balance" ? (
                  <>
                    <div className={s.portion}>Total pengeluaran<b>{currency(summary.total)}</b></div>
                    {summary.rows.map((r, i) => (
                      <section className={s.balanceCard} key={g.members[i].id}>
                        <div className={s.portion}>
                          <span><i>{g.people[i].charAt(0).toUpperCase()}</i>{g.people[i]}{i === me && " (kamu)"}</span>
                          <b className={r.net < 0 ? s.debit : s.credit}>
                            {r.net < 0 ? "−" : r.net > 0 ? "+" : ""}{currency(Math.abs(r.net))}
                          </b>
                        </div>
                        <div className={s.portion}>Dibayar<b>{currency(r.paid)}</b></div>
                        <div className={s.portion}>Tanggungan<b>{currency(r.owed)}</b></div>
                      </section>
                    ))}
                  </>
                ) : (
                  <div className={s.options}>
                    {owner && <button onClick={() => menu("edit")}><Icon name="edit" /> Ubah informasi grup</button>}
                    <button onClick={() => menu("balance")}><Icon name="chart" /> Rincian saldo</button>
                    {owner && g.stage !== "active" && <button disabled={busy} onClick={() => {
                      if (window.confirm("Buka kembali grup? Pembayaran yang sudah dikonfirmasi tetap tercatat."))
                        void act({action:"reopen"});
                    }}><Icon name="undo" /> Buka kembali</button>}
                    <Export group report={() => groupReport(g)} />
                    {data && canDeleteGroup(g, data.me) && <button disabled={busy} className={s.removeGroup} onClick={() => {
                      if (window.confirm("Hapus grup “" + g.name + "” untuk semua anggota? Grup dan riwayatnya tidak akan bisa diakses lagi."))
                        void act({action:"deleteGroup"});
                    }}><Icon name="trash" /> Hapus grup</button>}
                  </div>
                )}
              </Sheet>
            )}
            <nav className={s.tabs} aria-label="Bagian grup">
              {["Ringkasan", "Transaksi", "Anggota", "Pelunasan"].map((t, i) => (
                <button
                  key={t}
                  aria-pressed={tab === i}
                  onClick={() => changeTab(i)}
                >
                  {t}
                </button>
              ))}
            </nav>
          </header>
        )}
        {status}
        {msg && !extras && (
          <p role="status" className={s.notice}>
            {msg}
          </p>
        )}
        {data && (g || mode) && (
          <fieldset className={s.wrap} disabled={busy}>
            {!g ? (
                <Section title={mode === "create" ? "Buat grup" : "Gabung grup"}>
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
                          <label>
                            Nama kamu di grup
                            <input
                              name="alias"
                              required
                              maxLength={32}
                              defaultValue={accountName.slice(0, 32)}
                            />
                          </label>
                          <Names
                            commitOnBlur={false}
                            values={friends}
                            set={setFriends}
                            pending={pending}
                            type={type}
                          />
                          <input
                            type="hidden"
                            name="names"
                            value={[...friends, pending]
                              .filter(Boolean)
                              .join(",")}
                          />
                          <strong>Periode grup</strong>
                          <div className="lunas-tabs period-switch">
                            {["Rentang tanggal", "Tanpa batas"].map(
                              (label, i) => (
                                <button
                                  key={label}
                                  type="button"
                                  aria-pressed={
                                    period === (i ? "open" : "trip")
                                  }
                                  onClick={() => periodSet(i ? "open" : "trip")}
                                >
                                  {label}
                                </button>
                              ),
                            )}
                          </div>
                          {period === "trip" && (
                            <div className="group-dates">
                              <label>
                                Mulai
                                <input
                                  required
                                  type="date"
                                  name="start"
                                  value={start}
                                  onChange={(e) => {
                                    const date = e.target.value;
                                    setStart(date);
                                    if (end < date) setEnd(date);
                                  }}
                                />
                              </label>
                              <label>
                                Berakhir
                                <input
                                  required
                                  type="date"
                                  name="end"
                                  min={start}
                                  value={end}
                                  onChange={(e) => setEnd(e.target.value)}
                                />
                              </label>
                            </div>
                          )}
                        </>
                      ) : (
                        <Claim invite={invite} />
                      )}
                      <div className={s.actions}>
                        <button className={s.primary}>
                          {mode === "create"
                            ? "Simpan grup"
                            : "Kirim permintaan"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            show("");
                            setFriends([]);
                            type("");
                          }}
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                </Section>
            ) : (
              <>
                {tab === 0 && summary && mine && (
                  <div className={s.hero}>
                    <div>Total pengeluaran</div>
                    <strong>{currency(summary.total)}</strong>
                    <div className={s.stats}>
                      <div>
                        Kamu bayar<b>{currency(mine.paid)}</b>
                      </div>
                      <div>
                        Tanggunganmu<b>{currency(mine.owed)}</b>
                      </div>
                      <div>
                        {mine.net < 0 ? "Kamu kirim" : "Kamu terima"}
                        <b className={mine.net < 0 ? s.negative : s.positive}>
                          {currency(Math.abs(mine.net))}
                        </b>
                      </div>
                    </div>
                  </div>
                )}
                {owner && g.requests.length > 0 && (
                  <Section title="Permintaan bergabung">
                    {g.requests.map((r) => (
                      <div key={r.id} className={s.actions}>
                        <strong>
                          {r.account || r.name} minta bergabung sebagai {r.name}
                        </strong>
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
                {tab < 2 && (
                  <section className={s.card}>
                    <div className={s.line}>
                      <h2>{tab === 0 ? "Transaksi terbaru" : "Transaksi"}</h2>
                      {tab === 0 && (
                        <button onClick={() => changeTab(1)}>
                          Lihat semua
                        </button>
                      )}
                    </div>
                    {!g.expenses.length && <p>Belum ada pengeluaran.</p>}
                    {(tab === 0 ? g.expenses.slice(0, 3) : g.expenses).map(
                      (e, index) => (
                        <details className={s.tx} key={e.id}>
                          <summary>
                            <span className={s.tile}>
                              <Icon name={category(e.name)} />
                            </span>
                            <span>
                              {e.name}
                              <small>
                                {g.people[e.by]} · {shortDate(e.date)}
                              </small>
                            </span>
                            <strong>{currency(e.amount)}</strong>
                            <Icon name="next" />
                          </summary>
                          {e.items?.map((item, j) => (
                            <p key={j}>
                              {item.name} · {currency(item.amount)} ·{" "}
                              {g.people
                                .filter((_, k) => item.who[k])
                                .join(", ")}
                            </p>
                          ))}
                          {e.parts.map(
                            (part, k) =>
                              part > 0 && (
                                <div key={k} className={s.row}>
                                  {g.people[k]}
                                  <b>{currency(part)}</b>
                                </div>
                              ),
                          )}
                          {g.stage === "active" &&
                            !isClosed(g, index) && canEdit && (owner || me === e.author) && (
                              <button
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      "Hapus " +
                                        e.name +
                                        " dan hitung ulang saldo?",
                                    )
                                  )
                                    void act({
                                      action: "remove",
                                      target: e.id,
                                    });
                                }}
                              >
                                Hapus pengeluaran
                              </button>
                            )}
                        </details>
                      ),
                    )}
                  </section>
                )}
                {(tab === 0 || tab === 2) && (
                  <section className={s.card}>
                    <div className={s.line}>
                      <h2>{tab === 2 ? "Anggota (" + g.people.length + ")" : "Saldo anggota"}</h2>
                      {tab === 2 && manage && (
                        <button className={s.addPerson} onClick={() => { info(""); setAdding(true); }}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M19 6v8m-4-4h8"/>
                          </svg> Tambah anggota
                        </button>
                      )}
                      {tab === 0 && (
                        <button onClick={() => changeTab(2)}>Rincian</button>
                      )}
                    </div>
                    {tab === 2 && manage && adding && (
                      <Sheet title="Tambah anggota" close={() => setAdding(false)}>
                        {msg && <p role="alert">{msg}</p>}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void act({
                              action: "addMember",
                              names: [...friends, pending].join(","),
                            });
                          }}
                        >
                          <Names
                            commitOnBlur={false}
                            values={friends}
                            set={setFriends}
                            pending={pending}
                            type={type}
                          />
                          <button className={s.primary}>Tambah anggota</button>
                        </form>
                      </Sheet>
                    )}
                    {tab === 2 && owner && selected && (
                      <Sheet title={selected.name} close={() => setMemberId("")}>
                        {msg && <p role="alert">{msg}</p>}
                        <form onSubmit={e => {
                          e.preventDefault();
                          void act({ action: "renameMember", target: selected.id,
                            name: new FormData(e.currentTarget).get("name") });
                        }}>
                          <label>Ganti nama anggota
                            <input name="name" defaultValue={selected.name} required maxLength={32}/>
                          </label>
                          <button className={s.primary}>Simpan nama</button>
                        </form>
                        {!selected.vacant && selected.id !== data.me && !selected.readOnly && (
                          <button className={s.danger} onClick={() => {
                            if (window.confirm("Cabut akses edit pengeluaran untuk " + selected.name + "? Saldo dan pembayaran tetap tersimpan."))
                              void act({ action: "revokeEdit", target: selected.id });
                          }}>Cabut akses edit</button>
                        )}
                      </Sheet>
                    )}
                    {summary?.rows.map(({ name, net }, i) => (
                      <div className={s.person} key={g.members[i].id}>
                        <span>{name.slice(0, 1).toUpperCase()}</span>
                        <div>
                          {name}{i === me && <em> (kamu)</em>}
                          {tab === 2 && <small>{i === 0 ? "Pemilik" : g.members[i].vacant ?
                            "Belum terhubung" : g.members[i].readOnly ? "Hanya lihat" : "Bisa edit"}</small>}
                        </div>
                        {tab === 2 ? owner && (
                          <button aria-label={"Opsi " + name} onClick={() => {
                            info(""); setMemberId(g.members[i].id);
                          }}>
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>
                            </svg>
                          </button>
                        ) : (
                          <strong className={net < 0 ? s.negative : s.positive}>
                            {net === 0 ? "Rp -" : (net > 0 ? "+" : "−") + currency(Math.abs(net))}
                          </strong>
                        )}
                      </div>
                    ))}
                    {tab === 0 && (
                      <button className={s.settle} onClick={() => changeTab(3)}>
                        <Icon name="settle" /> Pelunasan
                      </button>
                    )}
                  </section>
                )}
                {tab === 3 && (
                  <section className={s.card + " " + s.settlement}>
                    <div className={s.line}>
                      <h2>Sisa pelunasan</h2>
                      {owner && g.stage !== "active" && (
                        <button onClick={() => {
                          if (window.confirm("Buka kembali grup? Pembayaran yang sudah dikonfirmasi tetap tercatat."))
                            void act({ action: "reopen" });
                        }}>↶ Buka kembali</button>
                      )}
                    </div>
                    {g.stage === "active" && (owner ? (
                      <button className={s.settle} onClick={() => {
                        if (window.confirm("Mulai pelunasan? Pengeluaran dibekukan sampai grup dibuka kembali."))
                          void act({ action: "settle" });
                      }}><Icon name="settle" /> Mulai pelunasan</button>
                    ) : <p>Menunggu pemilik memulai pelunasan.</p>)}
                    {g.stage === "done" && <p className={s.allPaid}>Semua saldo lunas.</p>}
                    {g.due.map((t, index) => {
                      const [action] = transferActions(g, me, t);
                      const names = g.people[t.from] + " → " + g.people[t.to];
                      return (
                        <div className={s.transfer} key={t.from + ":" + t.to + ":" + index}>
                          <div><strong>{names}</strong>
                            <small data-state={t.state}>{t.state === "pending" ? "Menunggu konfirmasi" : "Belum dibayar"}</small>
                          </div>
                          <b>{currency(t.amount)}</b>
                          {action === "recordPayment" ? (
                            <button onClick={() => {
                              if (window.confirm("Catat pembayaran " + names + " sebesar " + currency(t.amount) + "?"))
                                void act({ action: "recordPayment", index });
                            }}>Konfirmasi</button>
                          ) : action === "report" ? (
                            <button onClick={() => act({ action: "report", index })}>Sudah transfer</button>
                          ) : action === "confirm" ? (
                            <div className={s.reviewActions}>
                              <button onClick={() => act({ action: "confirm", index })}>Konfirmasi</button>
                              <button className={s.reject} onClick={() => act({ action: "reject", index })}>Tolak</button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </section>
                )}
                {tab === 3 && g.payments.length > 0 && (
                  <section className={s.card}>
                    <h2>Pembayaran selesai</h2>
                    {g.payments.map((p, k) => (
                      <div className={s.transfer} key={k}>
                        <div>
                          <strong>{g.people[p.from]} → {g.people[p.to]}</strong>
                          <small data-state="paid">Lunas</small>
                          {p.date && <time dateTime={p.date}>{when(p.date)}</time>}
                        </div>
                        <b>{currency(p.amount)}</b>
                        {(owner || p.to === me) && (
                          <button className={s.correct} onClick={() => {
                            if (window.confirm("Batalkan pembayaran " + g.people[p.from] + " → " +
                              g.people[p.to] + " sebesar " + currency(p.amount) + " dan hitung ulang saldo?"))
                              void act({action: "correctPayment", index: k});
                          }}>Koreksi pembayaran</button>
                        )}
                      </div>
                    ))}
                  </section>
                )}
              </>
            )}
          </fieldset>
        )}
      </main>
    </div>
  );
}
export function GroupPayments({
  open,
  source,
}: {
  open: Open;
  source: ReturnType<typeof useGroups>;
}) {
  const { data, status, load } = source;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const labels = {
    recordPayment: "Tandai lunas", report: "Sudah transfer", confirm: "Terima", reject: "Tolak",
  };
  async function submit(id: string, revision: number, index: number, action: TransferAction) {
    if (busy) return;
    setBusy(id + ":" + index + ":" + action);
    setError("");
    try {
      const result = await send({ id, revision, action, index });
      window.dispatchEvent(new Event("lunas:actions"));
      if (result.settled) askSupport();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Pembayaran gagal diperbarui.");
    } finally {
      await load();
      setBusy("");
    }
  }

  const cards = data?.groups.map(({ id, revision, document: g }) => {
    const transfers = visibleTransfers(g, data.me);
    if (!transfers.length) return null;
    const me = g.members.findIndex(m => m.id === data.me);
    return (
      <article className={payment.billCard} key={id}>
        <div className={payment.billHeader}>
          <div className={payment.billHeading}><h2>{g.name}</h2></div>
          <span className={payment.createdDate}>{periodLabel(g.start, g.end)}</span>
          <button type="button" className={payment.detailButton} onClick={() => open(id)}>
            Detail <span aria-hidden="true">→</span>
          </button>
        </div>
        <div className={payment.participantList}>
          {transfers.map(t => {
            // The API expects the position in the full group, including hidden transfers.
            const index = g.due.indexOf(t);
            const names = g.people[t.from] + " → " + g.people[t.to];
            const actions = transferActions(g, me, t);
            const pending = t.state === "pending";
            return (
              <div className={payment.participantRow} key={t.from + ":" + t.to + ":" + index}>
                <div className={payment.participantInfo}>
                  <div className={payment.avatar} aria-hidden="true">
                    {g.people[t.from].trim().charAt(0).toUpperCase()}
                  </div>
                  <div className={payment.participantText}>
                    <strong>{names}</strong>
                    <span className={pending ? payment.waitingStatus : s.unpaidStatus}>
                      <span className={payment.statusDot} />
                      {pending ? "Menunggu konfirmasi" : "Belum lunas"}
                    </span>
                  </div>
                  <b className={payment.transferAmount}>{currency(t.amount)}</b>
                </div>
                {actions.length > 0 && (
                  <div className={payment.participantActions}>
                    {actions.map(action => (
                      <button type="button" key={action} disabled={!!busy}
                        className={action === "confirm" ? payment.acceptButton :
                          action === "reject" ? payment.rejectButton : payment.setPaidButton}
                        onClick={() => {
                          if (action === "recordPayment" &&
                              !window.confirm("Catat pembayaran " + names + " sebesar " + currency(t.amount) + "?")) return;
                          void submit(id, revision, index, action);
                        }}>
                        {busy === id + ":" + index + ":" + action ? "Memproses…" : labels[action]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </article>
    );
  }).filter(Boolean);
  return (
    <>
      <h2 className="payment-label">Shared Expenses</h2>
      {status}
      {error && <p role="alert" className={s.warning}>{error}</p>}
      {cards && (cards.length ? (
        <section className={payment.billList}>{cards}</section>
      ) : (
        <section className={payment.emptyState}>
          <div className={payment.emptyIcon}>✓</div>
          <h2>Tidak ada transfer grup tertunda</h2>
          <p>Semua pembayaran sudah ditinjau.</p>
        </section>
      ))}
    </>
  );
}

function Claim({ invite }: { invite: string }) {
  const [code, set] = useState(invite),
    [data, found] = useState<{ name: string; allowNew: boolean; choices: string[] } | null>(null),
    [error, fail] = useState(""),
    [other, choose] = useState(false);
  useEffect(() => {
    let active = true;
    if (code.length === 36)
      send({ action: "lookup", code })
        .then((d) => {
          if (active) found(d);
        })
        .catch((e) => {
          if (active) fail(e.message);
        });
    return () => {
      active = false;
    };
  }, [code]);
  return (
    <>
      <label>
        Kode undangan
        <input
          name="code"
          value={code}
          required
          maxLength={36}
          onChange={(e) => {
            found(null);
            choose(false);
            fail("");
            set(e.target.value.trim());
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <label>
        {data?.name} · Pilih namamu
        <select
          required
          name={other ? undefined : "alias"}
          defaultValue=""
          onChange={(e) =>
            choose(!!data?.allowNew && e.target.selectedIndex === e.target.options.length - 1)
          }
        >
          <option value="" disabled>
            {data ? "Pilih nama" : "Masukkan kode dulu"}
          </option>
          {data?.choices.map((n) => (
            <option key={n}>{n}</option>
          ))}
          {data?.allowNew && <option value="new">Nama belum ada</option>}
        </select>
      </label>
      {other && (
        <label>
          Ajukan nama baru
          <input required name="alias" maxLength={32} />
        </label>
      )}
      {data && !data.allowNew && !data.choices.length
        ? <p role="status">Tidak ada nama yang tersedia untuk dihubungkan.</p>
        : <p>Nama akun boleh berbeda. Organizer akan memeriksa permintaanmu.</p>}
    </>
  );
}
