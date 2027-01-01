"use client";
import { Names } from "@/components/People";
import { Skeleton } from "@/components/layout/Surface";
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
import AppNavigation from "@/components/layout/AppNavigation";
import layout from "@/features/history/components/HistoryScreen.module.css";
import { balance, currency, type Snapshot } from "./model";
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
export function useGroups() {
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
  return { data, load, status, error };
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
type Nav = {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
};
export default function Groups({
  initial,
  accountName,
  invite,
  ...nav
}: Nav & { accountName: string; initial: string; invite: string }) {
  const { data, status, load } = useGroups();
  const [friends, setFriends] = useState<string[]>([]),
    [pending, type] = useState("");
  const [period, periodSet] = useState("trip");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);

  const [id, open] = useState(initial);
  const [tab, setTab] = useState(0);
  const [sharing, share] = useState(false),
    [extras, menu] = useState(false);
  const [unread, count] = useState(0);
  const changeTab = (next: number) => {
    setTab(next);
    share(false);
    menu(false);
  };

  const [mode, show] = useState(invite ? "join" : "");
  const [msg, info] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    function returnToList() {
      open("");
      setTab(0);
      share(false);
      menu(false);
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
      select(result.id || "");
      if (["create", "addMember"].includes(String(body.action))) {
        setFriends([]);
        type("");
      }
      if (result.settled) askSupport();
      info(result.message);
    } catch (e) {
      info(e instanceof Error ? e.message : "Gagal menyimpan.");
      await load();
    } finally {
      lock(false);
    }
  }
  if (mode === "expense" && g && row)
    return (
      <div className={layout.historyLayout}>
        <AppNavigation activeItem="groups" {...nav} />
        <main className={layout.historyMain + " lunas-surface"}>
          <div className={s.expTitle}>
            <h1>Tambah pengeluaran</h1>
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
      <AppNavigation activeItem="groups" onUnread={count} {...nav} />
      <main className={layout.historyMain + " lunas-surface"}>
        {!g ? (
          <section className={layout.pageHeading}>
            <h1>Shared Expenses</h1>
          </section>
        ) : (
          <header className={s.groupHead}>
            <div className={s.bar}>
              <button onClick={() => select("")} aria-label="Semua grup">
                <b>L</b> LUNAS
              </button>
              <button aria-label="Notifikasi" onClick={nav.onActivityClick}>
                <Icon name="bell" />
                {unread > 0 && <i />}
              </button>
              <button aria-label="Profil" onClick={nav.onProfileClick}>
                <span>{accountName.slice(0, 1).toUpperCase()}</span>
                <Icon name="down" />
              </button>
            </div>
            <button className="profile-back" onClick={() => select("")}>
              <Icon name="back" /> Semua grup
            </button>
            <div className={s.heading}>
              <h1>{g.name}</h1>
              <span>● {stages[g.stage]}</span>
            </div>
            <div className={s.meta}>
              <Icon name="calendar" />
              {periodLabel(g.start, g.end)} <span>·</span>{" "}
              <Icon name="people" />
              {g.people.length} anggota
            </div>
            <div className={s.commands}>
              {owner && g.stage === "active" && (
                <button
                  aria-expanded={sharing}
                  onClick={() => {
                    share(!sharing);
                    menu(false);
                  }}
                >
                  <Icon name="share" /> Bagikan
                </button>
              )}
              {(g.stage === "active" || g.couple) && (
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
                aria-expanded={extras}
                onClick={() => {
                  menu(!extras);
                  share(false);
                }}
              >
                •••
              </button>
            </div>
            {sharing && owner && g.stage === "active" && (
              <Section title="Undang anggota">
                <Invite name={g.name} code={g.invite} />
              </Section>
            )}
            {extras && (
              <Section title="Unduh laporan">
                <Export report={() => groupReport(g)} />
              </Section>
            )}
            <nav className={s.tabs} aria-label="Bagian grup">
              {["Ringkasan", "Transaksi", "Anggota"].map((t, i) => (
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
        {msg && (
          <p role="status" className={s.notice}>
            {msg}
          </p>
        )}
        {data && (
          <fieldset className={s.wrap} disabled={busy}>
            {!g ? (
              <>
                <Section
                  title={
                    mode === "create"
                      ? "Buat grup"
                      : mode === "join"
                        ? "Gabung grup"
                        : "Grup saya"
                  }
                >
                  {!mode && (
                    <div className={s.actions}>
                      <button
                        className={s.primary}
                        onClick={() => show("create")}
                      >
                        + Buat grup
                      </button>
                      <button onClick={() => show("join")}>Gabung grup</button>
                    </div>
                  )}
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
                  )}
                  {!mode && <List data={data} open={select} />}
                </Section>
              </>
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
                          {mine.net ? currency(Math.abs(mine.net)) : "Rp -"}
                        </b>
                      </div>
                    </div>
                  </div>
                )}
                {owner && g.stage === "active" && g.requests.length > 0 && (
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
                {tab !== 2 && (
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
                      (e) => (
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
                            (owner || me === e.author) && (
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
                {tab !== 1 && (
                  <section className={s.card}>
                    <div className={s.line}>
                      <h2>Saldo anggota</h2>
                      {tab === 0 && (
                        <button onClick={() => changeTab(2)}>Rincian</button>
                      )}
                    </div>
                    {tab === 2 && owner && g.stage === "active" && (
                      <details className="lb-fold">
                        <summary>Tambah peserta</summary>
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
                          <button className={s.primary}>Simpan peserta</button>
                        </form>
                      </details>
                    )}
                    {summary?.rows.map(({ name, net, paid, owed }, i) => (
                      <div className={s.person} key={g.members[i].id}>
                        <span>{name.slice(0, 1).toUpperCase()}</span>
                        <div>
                          {name}
                          {i === me && <em> (kamu)</em>}
                          {tab === 2 && (
                            <small>
                              {g.members[i].vacant ? "Belum terhubung · " : ""}
                              Bayar {currency(paid)} · Porsi {currency(owed)}
                            </small>
                          )}
                        </div>
                        <strong className={net < 0 ? s.negative : s.positive}>
                          {net === 0
                            ? "Rp -"
                            : (net > 0 ? "+" : "−") + currency(Math.abs(net))}
                        </strong>
                      </div>
                    ))}
                    {owner && g.stage === "active" && g.expenses.length > 0 && (
                      <button
                        className={s.settle}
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
                        <Icon name="settle" /> Mulai pelunasan
                      </button>
                    )}
                  </section>
                )}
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
export function GroupPayments({
  open,
  source,
}: {
  open: Open;
  source: ReturnType<typeof useGroups>;
}) {
  const { data, status } = source;
  const rows = data?.groups.flatMap(({ id, document: g }) => {
    const i = g.members.findIndex((m) => m.id === data.me);
    return g.due
      .filter((t) => t.from === i || t.to === i)
      .map((t, k) => (
        <button
          key={id + k}
          className={s.row + " payment-surface"}
          onClick={() => open(id)}
        >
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
    <div>
      <h2 className="payment-label">Shared Expenses</h2>
      <section className={s.panel}>
        {status}
        {rows}
        {rows?.length === 0 && <p>Tidak ada transfer grup tertunda.</p>}
      </section>
    </div>
  );
}

function Claim({ invite }: { invite: string }) {
  const [code, set] = useState(invite),
    [data, found] = useState<{ name: string; choices: string[] } | null>(null),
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
            choose(e.target.selectedIndex === e.target.options.length - 1)
          }
        >
          <option value="" disabled>
            {data ? "Pilih nama" : "Masukkan kode dulu"}
          </option>
          {data?.choices.map((n) => (
            <option key={n}>{n}</option>
          ))}
          {data && <option value="new">Nama belum ada</option>}
        </select>
      </label>
      {other && (
        <label>
          Ajukan nama baru
          <input required name="alias" maxLength={32} />
        </label>
      )}
      <p>Nama akun boleh berbeda. Organizer akan memeriksa permintaanmu.</p>
    </>
  );
}
