import { split, ledger, startSettlement, confirmPayment } from "./ledger.js";

type Person = { id: string; name: string };
type Transfer = {
  from: number;
  to: number;
  amount: number;
  state: "pending" | "unpaid" | "paid";
  date?: string;
};
export type Group = {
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
export function balance(g: Group): {
  total: number;
  rows: { net: number; name: string }[];
} {
  return ledger(g);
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
    const group: Group = {
      name: label(b.name),
      people: [name],
      members: [{ id: user, name }],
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
  let audience = g.members.map((m) => m.id);
  let note = "";
  if (action === "join") {
    check(
      b.code === g.invite &&
        i < 0 &&
        g.stage === "active" &&
        !g.requests.some((m) => m.id === user) &&
        g.requests.length < 50,
      "Undangan tidak tersedia atau permintaan sudah dikirim.",
    );
    const name = label(b.alias, 32);
    check(
      ![...g.members, ...g.requests].some(
        (m) => m.name.toLowerCase() === name.toLowerCase(),
      ),
      "Nama sudah dipakai di grup ini.",
    );
    g.requests.push({ id: user, name });
    audience = [g.members[0].id, user];
    note = name + " meminta bergabung";
  } else {
    check(i >= 0);
    const actor = g.people[i];
    switch (action) {
      case "approve":
      case "deny": {
        check(owner && g.stage === "active");
        const request = g.requests.find((m) => m.id === b.target);
        check(request);
        g.requests = g.requests.filter((m) => m.id !== request.id);
        if (action === "approve") {
          check(g.members.length < 50, "Grup sudah penuh.");
          g.members.push(request);
          g.people.push(request.name);
          audience.push(request.id);
          note = request.name + " bergabung";
        } else {
          audience = [user, request.id];
          note = "Permintaan " + request.name + " ditolak";
        }
        break;
      }
      case "expense": {
        check(g.stage === "active" || (g.couple && g.stage === "settlement"));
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
        g.expenses.unshift({
          id: crypto.randomUUID(),
          name,
          by,
          amount,
          date,
          parts: split(amount, weights),
          author: i,
        });
        note =
          actor +
          " menambahkan " +
          name +
          " · " +
          currency(amount) +
          " · dibayar " +
          g.people[by];
        break;
      }
      case "remove": {
        const e = g.expenses.find((x) => x.id === b.target);
        check(e && (owner || e.author === i) && g.stage === "active");
        g.expenses = g.expenses.filter((x) => x.id !== b.target);
        note = actor + " menghapus " + e.name + " · " + currency(e.amount);
        break;
      }
      case "settle": {
        check(
          owner &&
            g.stage === "active" &&
            g.expenses.length &&
            !g.requests.length,
          "Selesaikan permintaan anggota dan masukkan pengeluaran dulu.",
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
          note = actor + " mengirim konfirmasi pembayaran ke " + g.people[t.to];
        } else {
          check(i === t.to && t.state === "pending");
          if (action === "confirm") {
            confirmPayment(g, k, "transfer", new Date().toISOString());
            note = actor + " menerima pembayaran dari " + g.people[t.from];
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
  return { group: g, note, audience };
}
