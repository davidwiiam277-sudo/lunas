import { split, ledger, settle, startSettlement, confirmPayment, reopen } from "./ledger.js";

type Person = { id: string; name: string; vacant?: boolean; readOnly?: boolean; account?: string };
type Transfer = {
  from: number;
  to: number;
  amount: number;
  state: "pending" | "unpaid" | "paid";
  date?: string;
};
export type Group = {
  createdAt?: string;
  description?: string;
  deleted?: boolean;
  closed?: { expenses: number; payments: number };
  priorClose?: { expenses: number; payments: number };
  name: string;
  members: Person[];
  people: string[];
  requests: Person[];
  expenses: {
    id: string;
    name: string;
    by: number;
    author: number;
    date: string;
    amount: number;
    parts: number[];
    items?: { name: string; amount: number; who: boolean[] }[];
  }[];
  due: Transfer[];
  payments: Transfer[];
  stage: "active" | "settlement" | "done";
  couple: boolean;
  start: string;
  end: string;
  invite: string;
};
export type RecordRow = {
  id: string;
  revision: number;
  document: Group;
  updated_at: string;
};
export type Notice = {
  id: number;
  group_id: string | null;
  bill_id: string | null;
  title: string;
  message: string;
  created_at: string;
};
export type Snapshot = { groups: RecordRow[]; events: Notice[]; me: string };
export const currency = (n: number) => "Rp" + n.toLocaleString("id-ID");
export function visibleTransfers(g: Group, user: string) {
  const i = g.members.findIndex(m => m.id === user);
  return g.due.filter(t => i === 0 || t.from === i || t.to === i);
}
export function balance(g: Group): {
  total: number;
  rows: { net: number; name: string; paid: number; owed: number }[];
} {
  const closed = closedPeriod(g);
  const current = ledger({
    ...g,
    expenses: g.expenses.slice(0, g.expenses.length - closed.expenses),
    payments: g.payments.slice(closed.payments),
  });
  // A correction can reopen a transfer from an older period. Keep current
  // spending separate, but include every unpaid balance in the net amounts.
  if (closed.expenses || closed.payments) {
    const full = ledger(g);
    for (let i = 0; i < g.people.length; i++) current.rows[i].net = full.rows[i].net;
  }
  return current;
}
// Expenses are prepended, transfers appended. Keep the original records for exports.
function closedPeriod(g: Group) {
  if (g.closed) return g.closed;
  if (g.stage === "done" || (g.couple && g.stage === "active" &&
      g.payments.length && ledger(g).rows.every((r: {net:number}) => !r.net)))
    return { expenses: g.expenses.length, payments: g.payments.length };
  return { expenses: 0, payments: 0 };
}
export function canDeleteGroup(g: Group, user: string) {
  return g.members[0].id === user && !g.deleted &&
    (g.stage === "done" || (g.couple && g.stage === "active" && !g.requests.length &&
      g.expenses.length > 0 && closedPeriod(g).expenses === g.expenses.length)) &&
    !g.due.length && ledger(g).rows.every((r: { net: number }) => r.net === 0);
}
export function isClosed(g: Group, index: number) {
  return index >= g.expenses.length - closedPeriod(g).expenses;
}
export class Invalid extends Error {}
function check(
  test: unknown,
  msg = "Tindakan tidak tersedia. Muat ulang grup.",
): asserts test {
  if (!test) throw new Invalid(msg);
}
function label(x: unknown, n = 60) {
  check(
    typeof x === "string" && x.trim() && x.trim().length <= n,
    "Periksa nama dan panjang teks.",
  );
  return x.trim();
}
function day(x: unknown) {
  check(
    typeof x === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(x) &&
      Number.isFinite(Date.parse(x)) &&
      new Date(x).toISOString().slice(0, 10) === x,
    "Tanggal tidak valid.",
  );
  return x;
}
export function change(
  old: Group | null,
  user: string,
  b: Record<string, unknown>,
) {
  const action = b.action;
  if (!old) {
    check(action === "create");
    const name = label(b.alias, 32),
      start = b.start ? day(b.start) : "",
      end = b.end ? day(b.end) : "";
    check(
      (!start && !end) || (start && end && start <= end),
      "Periksa periode grup.",
    );
    const names = [
      name,
      ...label(b.names, 1700)
        .split(/[,\n]/)
        .filter((t) => t.trim())
        .map((t) => label(t, 32)),
    ];
    check(
      names.length >= 2 &&
        names.length <= 50 &&
        new Set(names.map((n) => n.toLowerCase())).size === names.length,
      "Isi 2–50 nama berbeda termasuk kamu.",
    );
    const group: Group = {
      createdAt: new Date().toISOString(),
      name: label(b.name),
      people: names,
      members: names.map((n, k) =>
        k
          ? { name: n, id: crypto.randomUUID(), vacant: true }
          : { id: user, name: n },
      ),
      requests: [],
      expenses: [],
      payments: [],
      due: [],
      stage: "active",
      couple: !end,
      start,
      end,
      invite: crypto.randomUUID(),
    };
    return { group, note: name + " membuat grup", audience: [user] };
  }
  const g = structuredClone(old),
    i = g.members.findIndex((m) => m.id === user),
    owner = i === 0;
  check(!g.deleted, "Grup tidak ditemukan.");
  g.closed = closedPeriod(g);
  let audience = g.members.filter((m) => !m.vacant).map((m) => m.id);
  let note = "";
  if (action === "join") {
    check(
      b.code === g.invite &&
        i < 0 &&
        !g.requests.some((m) => m.id === user) &&
        g.requests.length < 50,
      "Undangan tidak tersedia atau permintaan sudah dikirim.",
    );
    const name = label(b.alias, 32);
    check(g.stage === "active" || g.members.some(m =>
      m.vacant && m.name.toLowerCase() === name.toLowerCase()
    ), "Pilih nama anggota yang belum terhubung.");
    check(
      ![...g.members.filter((m) => !m.vacant), ...g.requests].some(
        (m) => m.name.toLowerCase() === name.toLowerCase(),
      ),
      "Nama sudah dipakai di grup ini.",
    );
    g.requests.push({
      id: user,
      name,
      account:
        typeof b.account === "string" ? b.account.slice(0, 100) : undefined,
    });
    audience = [g.members[0].id];
    note = name + " meminta bergabung";
  } else {
    check(i >= 0);
    const actor = g.people[i];
    switch (action) {
      case "editGroup": {
        check(owner);
        const start = b.start ? day(b.start) : "";
        const end = b.end ? day(b.end) : "";
        check((!start && !end) || (start && end && start <= end &&
          g.expenses.every(e => start <= e.date && e.date <= end)),
          "Periode harus mencakup seluruh tanggal transaksi.");
        g.name = label(b.name);
        g.description = typeof b.description === "string" ? b.description.trim().slice(0, 500) : "";
        g.start = start;
        g.end = end;
        g.couple = !end;
        if (g.stage !== "active" && !g.due.length)
          g.stage = "done";
        note = actor + " mengubah informasi grup";
        break;
      }
      case "deleteCompleted":
      case "deleteGroup": {
        check(canDeleteGroup(g, user), "Hanya pemilik bisa menghapus grup yang sudah lunas.");
        check(!g.due.some(t => t.state === "pending"), "Tinjau konfirmasi yang tertunda dulu.");
        g.deleted = true;
        g.invite = crypto.randomUUID();
        note = actor + " menghapus grup";
        break;
      }
      case "approve":
      case "deny": {
        check(owner);
        const request = g.requests.find((m) => m.id === b.target);
        check(request);
        g.requests = g.requests.filter((m) => m.id !== request.id);
        if (action === "approve") {
          const slot = g.members.findIndex(
            (m) =>
              m.vacant && m.name.toLowerCase() === request.name.toLowerCase(),
          );
          check(!g.members.some(m => !m.vacant &&
            m.name.toLowerCase() === request.name.toLowerCase()),
            "Nama anggota sudah terhubung.");
          if (slot >= 0)
            g.members[slot] = { id: request.id, name: g.people[slot] };
          else {
            check(g.stage === "active", "Nama anggota tidak tersedia. Tinjau ulang permintaan ini.");
            check(g.members.length < 50, "Grup sudah penuh.");
            g.members.push({ id: request.id, name: request.name });
            g.people.push(request.name);
          }
          audience.push(request.id);
          note = request.name + " bergabung";
        } else {
          audience = [user, request.id];
          note = "Permintaan " + request.name + " ditolak";
        }
        break;
      }
      case "renameMember":
      case "revokeEdit": {
        check(owner);
        const index = g.members.findIndex(m => m.id === b.target);
        check(index >= 0);
        const member = g.members[index];
        if (action === "renameMember" && member.vacant)
          check(!g.requests.some(r => r.name.toLowerCase() === member.name.toLowerCase()),
            "Tinjau permintaan bergabung untuk nama ini dulu.");
        if (action === "revokeEdit") {
          check(index > 0 && !member.vacant && !member.readOnly);
          member.readOnly = true;
          note = actor + " mencabut akses edit " + member.name;
        } else {
          const name = label(b.name, 32);
          check(!/[,\n]/.test(name), "Isi satu nama.");
          const used = [...g.members.filter(m => m.id !== member.id), ...g.requests];
          check(!used.some(m => m.name.toLowerCase() === name.toLowerCase()),
            "Nama sudah dipakai di grup ini.");
          note = actor + " mengganti nama " + member.name + " menjadi " + name;
          member.name = name;
          g.people[index] = name;
        }
        break;
      }
      case "addMember": {
        check(owner && g.stage === "active");
        const names = label(b.names, 1700)
          .split(/[,\n]/)
          .filter((n) => n.trim())
          .map((n) => label(n, 32));
        const used = new Set(
          [...g.people, ...g.requests.map((r) => r.name)].map((n) =>
            n.toLowerCase(),
          ),
        );
        check(
          names.length && g.people.length + names.length <= 50,
          "Isi peserta baru. Maksimal 50 orang per grup.",
        );
        for (const name of names) {
          check(
            !used.has(name.toLowerCase()),
            "Nama sudah dipakai. Gunakan nama berbeda.",
          );
          used.add(name.toLowerCase());
          g.people.push(name);
          g.members.push({ name, id: crypto.randomUUID(), vacant: true });
        }
        note = actor + " menambahkan " + names.join(", ");
        break;
      }
      case "expense": {
        check(!g.members[i].readOnly, "Akses edit pengeluaran sudah dicabut.");
        check(g.stage === "active", "Buka kembali grup untuk menambah pengeluaran.");
        const amount = b.amount,
          by = b.by,
          weights = b.weights,
          date = day(b.date);
        check(
          !g.end || (date >= g.start && date <= g.end),
          "Tanggal di luar periode grup.",
        );
        check(
          typeof amount === "number" &&
            Number.isSafeInteger(amount) &&
            amount > 0 &&
            amount <= 1e12,
          "Periksa nominal.",
        );
        check(
          typeof by === "number" &&
            Number.isInteger(by) &&
            g.members[by] &&
            (owner || i === by),
          "Pilih pembayar yang sesuai.",
        );
        check(
          Array.isArray(weights) &&
            weights.length === g.people.length &&
            weights.every(
              (x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e12,
            ) &&
            weights.some((x) => x > 0),
          "Pilih peserta dan isi porsi yang valid.",
        );
        check(g.expenses.length < 1000, "Batas transaksi grup tercapai.");
        const name = label(b.name);
        check(b.method === "nominal" || b.method === "equal" || b.method === "scan", "Metode pembagian tidak valid.");
        check((b.method === "scan") === Array.isArray(b.items), "Periksa item pembagian.");
        if (b.method === "equal") check(weights.every(n => n === 0 || n === 1), "Periksa peserta bagi rata.");
        if (b.method === "nominal") {
          check(
            b.items === undefined &&
              weights.reduce((n: number, x: number) => n + x, 0) === amount,
            "Jumlah pembagian harus sama dengan nominal pengeluaran.",
          );
        }
        let items;
        if (b.items !== undefined) {
          check(
            Array.isArray(b.items) &&
              b.items.length > 0 &&
              b.items.length <= 100,
          );
          const portions = g.people.map(() => 0);
          items = b.items.map((t) => {
            check(
              t &&
                Number.isSafeInteger(t.amount) &&
                t.amount > 0 &&
                t.amount <= 1e12 &&
                Array.isArray(t.who) &&
                t.who.length === g.people.length &&
                t.who.every((v: unknown) => typeof v === "boolean") &&
                t.who.some(Boolean),
              "Periksa item dan pesertanya.",
            );
            split(t.amount, t.who.map(Number)).forEach(
              (x: number, k: number) => (portions[k] += x),
            );
            return { name: label(t.name, 100), amount: t.amount, who: t.who };
          });
          check(
            portions.every((x, k) => weights[k] === x),
            "Pembagian item tidak cocok.",
          );
        }
        g.expenses.unshift({
          id: crypto.randomUUID(),
          name,
          by,
          amount,
          date,
          parts: split(
            amount,
            items?.every((t) => t.who.every(Boolean))
              ? g.people.map(() => 1)
              : weights,
          ),
          items,
          author: i,
        });
        audience = audience.filter(id => id !== user);
        note =
          "Pengeluaran baru · " + actor +
          " menambahkan " +
          name +
          " · " +
          currency(amount) +
          " · dibayar " +
          g.people[by];
        break;
      }
      case "remove": {
        check(!g.members[i].readOnly, "Akses edit pengeluaran sudah dicabut.");
        const e = g.expenses.find((x) => x.id === b.target);
        check(e && !isClosed(g, g.expenses.indexOf(e)) && (owner || e.author === i) && g.stage === "active");
        g.expenses = g.expenses.filter((x) => x.id !== b.target);
        note = actor + " menghapus " + e.name + " · " + currency(e.amount);
        break;
      }
      case "settle": {
        check(
          owner &&
            g.stage === "active" &&
            !g.requests.length,
          "Selesaikan permintaan anggota sebelum pelunasan.",
        );
        startSettlement(g);
        note = g.due.length
          ? actor +
            " memulai pelunasan · " +
            g.due.length +
            " transfer belum lunas"
          : "Semua saldo sudah lunas";
        break;
      }
      case "reopen": {
        check(owner && g.stage !== "active");
        check(!g.due.some(t => t.state === "pending"),
          "Tinjau konfirmasi yang tertunda sebelum membuka kembali.");
        reopen(g);
        note = actor + " membuka kembali grup";
        break;
      }
      case "correctPayment": {
        const k = b.index;
        check(typeof k === "number" && Number.isInteger(k));
        const payment = g.payments[k];
        check(payment && payment.state === "paid" && (owner || payment.to === i),
          "Hanya pemilik atau penerima yang bisa mengoreksi pembayaran.");
        const { from, to, amount } = payment;
        if (k < g.closed.payments) {
          const previous = g.priorClose ?? { expenses: 0, payments: 0 };
          if (g.expenses.length === g.closed.expenses && k >= previous.payments) {
            g.closed = previous;
            delete g.priorClose;
          } else {
            g.closed.payments--;
            if (g.priorClose && k < g.priorClose.payments) g.priorClose.payments--;
          }
        }
        g.payments.splice(k, 1);
        if (g.stage === "active") {
          g.due = settle(g) as Group["due"];
        } else {
          // Preserve any other transfers awaiting confirmation.
          g.due.push({ from, to, amount, state: "unpaid" });
        }
        g.stage = "settlement";
        note = actor + " mengoreksi pembayaran " + g.people[from] + " → " + g.people[to] + " · " + currency(amount);
        break;
      }
      case "recordPayment": {
        const k = b.index;
        check(owner && g.stage === "settlement" && typeof k === "number" && Number.isInteger(k));
        const t = g.due[k];
        check(t && t.state === "unpaid" && (g.members[t.from].vacant || g.members[t.to].vacant));
        note = actor + " mencatat pembayaran " + g.people[t.from] + " → " +
          g.people[t.to] + " · " + currency(t.amount);
        confirmPayment(g, k, "manual", new Date().toISOString());
        break;
      }
      case "report":
      case "confirm":
      case "reject": {
        const k = b.index;
        check(
          typeof k === "number" &&
            Number.isInteger(k) &&
            g.stage === "settlement",
        );
        const t = g.due[k];
        check(t);
        if (action === "report") {
          check(i === t.from && t.state === "unpaid");
          t.state = "pending";
          audience = [g.members[t.to].vacant ? g.members[0].id : g.members[t.to].id];
          note = actor + " mengirim konfirmasi pembayaran ke " + g.people[t.to];
        } else {
          check((i === t.to || (owner && g.members[t.to].vacant)) && t.state === "pending");
          if (action === "confirm") {
            confirmPayment(g, k, "transfer", new Date().toISOString());
            note = actor + " mengonfirmasi pembayaran " + g.people[t.from] + " → " + g.people[t.to];
          } else {
            t.state = "unpaid";
            note =
              actor +
              " menolak konfirmasi " +
              g.people[t.from] +
              " · belum lunas";
          }
        }
        note += " · " + currency(t.amount);
        break;
      }
      default:
        throw new Invalid("Tindakan tidak dikenal.");
    }
  }
  if (["settle", "confirm", "recordPayment", "correctPayment"].includes(String(action)) &&
      !g.due.length) {
    // Older groups could receive expenses during settlement.
    g.due = settle(g) as Group["due"];
    g.stage = g.due.length ? "settlement" : g.couple ? "active" : "done";
    if (!g.due.length) {
      if (g.closed.expenses !== g.expenses.length || g.closed.payments !== g.payments.length)
        g.priorClose = g.closed;
      g.closed = { expenses: g.expenses.length, payments: g.payments.length };
    }
  }
  return { group: g, note, audience };
}
