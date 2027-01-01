import test from "node:test";
import assert from "node:assert/strict";
import api from "../src/features/groups/ledger.js";
const {
  ledger,
  split,
  settle,
  startSettlement,
  confirmPayment,
  reopen,
  seed,
} = api;
test("Bali Trip: total, saldo, dan tiga transfer", () => {
  const [g] = seed(),
    { rows, total } = ledger(g);
  assert.equal(total, 4000000);
  assert.deepEqual(
    rows.map((x) => x.net),
    [1150000, -250000, -450000, -450000],
  );
  assert.deepEqual(
    settle(g)
      .map((x) => [x.from, x.to, x.amount])
      .sort(),
    [
      [1, 0, 250000],
      [2, 0, 450000],
      [3, 0, 450000],
    ],
  );
});
test("Buka lagi setelah lunas, parkir dibagi empat tanpa tagihan ulang", () => {
  const [g] = seed();
  startSettlement(g);
  while (g.due.length) confirmPayment(g, 0, "Tunai", "2027-01-14");
  assert.equal(g.stage, "done");
  assert.ok(ledger(g).rows.every((x) => x.net === 0));
  reopen(g);
  g.expenses.push({
    amount: 100000,
    by: 0,
    parts: split(100000, [1, 1, 1, 1]),
  });
  assert.equal(g.payments.length, 3);
  assert.deepEqual(
    ledger(g).rows.map((x) => x.net),
    [75000, -25000, -25000, -25000],
  );
});
test("Sisa pembulatan deterministik, bobot, nominal dan persentase", () => {
  assert.deepEqual(split(100000, [1, 1, 1]), [33334, 33333, 33333]);
  assert.deepEqual(
    split(600000, [2, 1, 1, 1]),
    [240000, 120000, 120000, 120000],
  );
  assert.deepEqual(
    split(600000, [200000, 175000, 125000, 100000]),
    [200000, 175000, 125000, 100000],
  );
  assert.deepEqual(
    split(600000, [4000, 3000, 2000, 1000]),
    [240000, 180000, 120000, 60000],
  );
  assert.throws(() => split(50, [0, 0]));
  assert.throws(() => split(5, [-1, 1]));
});
test("Rantai tiga utang menjadi satu transfer", () => {
  const [g] = seed();
  g.expenses = [1, 2, 3].map((by) => ({
    by,
    amount: 100000,
    parts: g.people.map((_, i) => (i === by - 1 ? 100000 : 0)),
  }));
  assert.deepEqual(settle(g), [
    { from: 0, to: 3, amount: 100000, state: "unpaid" },
  ]);
});
test("Laporan pending belum mengubah saldo dan harus ditinjau", () => {
  const [g] = seed();
  startSettlement(g);
  const old = ledger(g);
  g.due[0].state = "pending";
  assert.deepEqual(ledger(g), old);
  assert.throws(() => reopen(g));
  confirmPayment(g, 0, "Transfer", "2027-01-14");
  reopen(g);
  assert.equal(settle(g).length, 2);
});
test("1000 variasi pembagian selalu seimbang setelah pelunasan", () => {
  for (let i = 1; i <= 1000; i++) {
    const [g] = seed(),
      amount = 10000001 * i,
      parts = split(amount, [i % 5, i + 1, i * i, 0]);
    assert.equal(
      parts.reduce((s, n) => s + n),
      amount,
    );
    g.expenses.push({ amount, parts, by: i % 4 });
    startSettlement(g);
    while (g.due.length) confirmPayment(g, 0, "Transfer", "2027-01-15");
    assert.ok(ledger(g).rows.every((x) => x.net === 0));
  }
});
const { receiptTotal } = api;
test("Grup tanpa batas tetap aktif, nominal terkunci dan pembayaran lama tidak ditagih ulang", () => {
  const g = seed()[1];
  startSettlement(g);
  g.expenses.unshift({
    ...g.expenses[0],
    by: 1,
    amount: 40000,
    parts: [20000, 20000],
  });
  assert.equal(g.due[0].amount, 90000);
  confirmPayment(g, 0, "Tunai", "2026-12-15");
  assert.equal(g.stage, "active");
  startSettlement(g);
  assert.equal(g.due[0].amount, 20000);
  assert.equal(g.due[0].from, 0);
  confirmPayment(g, 0, "Tunai", "2026-12-16");
  assert.deepEqual(settle(g), []);
  assert.equal(g.payments.length, 2);
});
test("Struk dengan biaya, diskon, pajak termasuk, dan peserta berbeda", () => {
  const d = {
    items: [
      { qty: 2, amount: 10000, who: [true, true] },
      { qty: 1, amount: 10000, who: [false, true] },
    ],
    fees: {
      tax: { mode: "percentage", value: 10 },
      serviceCharge: { value: 1500 },
      discount: { value: 3000 },
    },
  };
  assert.deepEqual(receiptTotal(d, 2).parts, [10500, 21000]);
  d.included = true;
  assert.deepEqual(receiptTotal(d, 2).parts, [9500, 19000]);
  d.items[0].qty = 0;
  assert.throws(() => receiptTotal(d, 2));
});
const { checkAssignment, assignAll } = api;
test("Setiap item dan setiap peserta harus terhubung", () => {
  const people = ["David", "Andi"],
    items = [
      { name: "Kopi", who: [false, false] },
      { name: "Teh", who: [true, false] },
    ];
  assert.throws(() => checkAssignment(items, people), /Kopi/);
  items[0].who[0] = true;
  assert.throws(() => checkAssignment(items, people), /Andi/);
  items[0].who = [false, true];
  assert.doesNotThrow(() => checkAssignment(items, people));
});
test("Bagi rata mengisi semua pilihan dan bisa dikosongkan", () => {
  const people = ["David", "Andi", "Nara"],
    d = {
      items: [{ who: [true, false, false] }, { who: [false, true, false] }],
    };
  assignAll(d, people, true);
  assert.ok(d.items.every((t) => t.who.every(Boolean)));
  assert.equal(d.even, true);
  assignAll(d, people, false);
  assert.ok(d.items.every((t) => !t.who.some(Boolean)));
  assert.equal(d.even, false);
});
