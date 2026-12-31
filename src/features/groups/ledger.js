/* Integer rupiah throughout. Preserve original participant order for ties. */
function split(amount, weights) {
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    weights.some((n) => !Number.isSafeInteger(n) || n < 0)
  )
    throw Error("Periksa nominal dan pembagian.");
  const sum = weights.reduce((s, x) => s + BigInt(x), 0n);
  if (!sum) throw Error("Pilih minimal satu peserta.");
  const values = weights.map((w) => BigInt(amount) * BigInt(w)),
    result = values.map((v) => Number(v / sum));
  const rank = values
    .map((v, i) => ({ i, r: v % sum }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  const left = amount - result.reduce((a, b) => a + b, 0);
  for (let k = 0; k < left; k++) result[rank[k].i]++;
  return result;
}
function ledger(g) {
  const rows = g.people.map((name, i) => ({
    name,
    i,
    paid: 0,
    owed: 0,
    settled: 0,
  }));
  let total = 0;
  for (const e of g.expenses) {
    if (
      !rows[e.by] ||
      e.parts.length > rows.length ||
      e.parts.some((x) => x < 0 || !Number.isSafeInteger(x)) ||
      e.parts.reduce((a, b) => a + b, 0) !== e.amount
    )
      throw Error("Pembagian tidak sesuai dengan nominal.");
    total += e.amount;
    rows[e.by].paid += e.amount;
    if (!Number.isSafeInteger(total)) throw Error("Total terlalu besar.");
    e.parts.forEach((x, i) => (rows[i].owed += x));
  }
  for (const p of g.payments) {
    rows[p.from].settled += p.amount;
    rows[p.to].settled -= p.amount;
  }
  for (const r of rows) r.net = r.paid - r.owed + r.settled;
  return { total, rows };
}
function settle(g) {
  const { rows } = ledger(g),
    due = [],
    all = rows.map((r) => r.net);
  while (all.some((x) => x < 0)) {
    let from = 0,
      to = 0;
    for (let i = 1; i < all.length; i++) {
      if (all[i] < all[from]) from = i;
      if (all[i] > all[to]) to = i;
    }
    let amount = Math.min(-all[from], all[to]);
    if (amount <= 0) throw Error("Saldo grup tidak seimbang.");
    due.push({ from, to, amount, state: "unpaid" });
    all[from] += amount;
    all[to] -= amount;
  }
  return due;
}
function startSettlement(g) {
  if (g.stage !== "active" || !g.expenses.length)
    throw Error("Belum ada transaksi aktif.");
  g.due = settle(g);
  g.stage = g.due.length ? "settlement" : g.couple ? "active" : "done";
}
function confirmPayment(g, k, method, date) {
  if (g.stage !== "settlement" || !g.due[k])
    throw Error("Pembayaran sudah diproses.");
  g.payments.push({ ...g.due.splice(k, 1)[0], method, date, state: "paid" });
  if (!g.due.length) g.stage = g.couple ? "active" : "done";
}
function reopen(g) {
  if (g.due.some((x) => x.state === "pending"))
    throw Error("Tinjau laporan pembayaran yang tertunda dulu.");
  g.due = [];
  g.stage = "active";
}
function seed() {
  const g = {
    id: "bali",
    name: "Bali Trip 2027",
    start: "2027-01-10",
    end: "2027-01-14",
    people: ["David", "Andi", "Budi", "Clara"],
    members: [0, 1, 2],
    requests: [],
    expenses: [],
    payments: [],
    due: [],
    stage: "active",
    desc: "",
  };
  for (let [name, amount, by, day, icon, w] of [
    ["Hotel Ubud", 2000000, 0, 10, "BedDouble"],
    ["Sewa mobil", 800000, 1, 10, "CarFront"],
    ["Makan malam", 400000, 2, 11, "Utensils"],
    ["Tiket wisata", 600000, 3, 12, "Ticket", [1, 1, 0, 1]],
    ["Bensin", 200000, 0, 13, "Fuel"],
  ]) {
    w = w || [1, 1, 1, 1];
    g.expenses.unshift({
      name,
      amount,
      by,
      date: "2027-01-" + day,
      icon,
      author: 0,
      method: "equal",
      weights: w,
      parts: split(amount, w),
    });
  }
  return [
    g,
    {
      ...g,
      id: "duo",
      couple: true,
      name: "David & Nara",
      start: "2026-12-01",
      end: "",
      people: ["David", "Nara"],
      members: [0, 1],
      requests: [],
      payments: [],
      due: [],
      expenses: [
        {
          name: "Makan malam",
          amount: 180000,
          date: "2026-12-12",
          method: "equal",
          by: 0,
          author: 0,
          weights: [1, 1],
          parts: [90000, 90000],
          icon: "Utensils",
        },
      ],
    },
  ];
}
if (typeof module !== "undefined")
  module.exports = {
    ledger,
    split,
    settle,
    startSettlement,
    confirmPayment,
    reopen,
    seed,
  };
function receiptTotal(d, n) {
  const costs = Array(n).fill(0);
  if (!d.items.length) throw Error("Tambah item dulu.");
  const lines = d.items.map((t) => {
    const q = t.qty ?? 1;
    if (
      !Number.isSafeInteger(q) ||
      q < 1 ||
      !Number.isSafeInteger(t.amount) ||
      t.amount <= 0
    )
      throw Error("Periksa jumlah dan harga satuan.");
    const shares = split(
      q * t.amount,
      costs.map((_, j) => Number(!!t.who[j])),
    );
    shares.forEach((x, j) => (costs[j] += x));
    return shares;
  });
  const subtotal = costs.reduce((x, y) => x + y, 0);
  const fees = ["tax", "serviceCharge", "discount"].map((k) => {
    const f = d.fees?.[k],
      v = Number(f?.value ?? 0);
    const x = f?.mode === "percentage" ? Math.round((subtotal * v) / 100) : v;
    if (!Number.isSafeInteger(x) || x < 0)
      throw Error("Periksa biaya tambahan.");
    return x;
  });
  if (d.included) fees[0] = 0;
  if (fees[2] > subtotal) throw Error("Diskon melebihi subtotal.");
  const extra = fees.map((x) => (x ? split(x, costs) : costs.map(() => 0)));
  const parts = costs.map(
    (x, i) => x + extra[0][i] + extra[1][i] - extra[2][i],
  );
  const amount = parts.reduce((x, y) => x + y, 0);
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw Error("Periksa total tagihan.");
  return {
    amount,
    parts,
    weights: parts.slice(),
    items: d.items,
    fees: d.fees,
    included: d.included,
    subtotal,
    lines,
    extra,
    charges: fees,
  };
}
if (typeof module !== "undefined") module.exports.receiptTotal = receiptTotal;

function checkAssignment(items, people) {
  const index = items.findIndex((t) => !people.some((_, i) => t.who[i]));
  if (index >= 0)
    throw Error(
      "Pilih minimal satu peserta untuk " +
        (items[index].name || "item " + (index + 1)) +
        ".",
    );
  const missing = people.filter((_, i) => !items.some((t) => t.who[i]));
  if (missing.length)
    throw Error(
      "Belum dapat item: " +
        missing.join(", ") +
        ". Pilih minimal satu item untuk setiap peserta.",
    );
}
function assignAll(d, people, on) {
  d.even = on;
  for (const t of d.items) t.who = people.map(() => on);
}
if (typeof module !== "undefined")
  Object.assign(module.exports, { checkAssignment, assignAll });
