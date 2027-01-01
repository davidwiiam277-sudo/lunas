import test from "node:test";
import assert from "node:assert/strict";
import { change, balance } from "../src/features/groups/model.ts";

function setup() {
  const { group } = change(null, "a", {
    action: "create",
    name: "Liburan",
    alias: "A",
    names: "B",
  });
  const joined = change(group, "b", {
    action: "join",
    code: group.invite,
    alias: "B",
  });
  assert.deepEqual(joined.audience, ["a"]);
  assert.throws(() =>
    change(joined.group, "b", { action: "approve", target: "b" }),
  );
  return change(joined.group, "a", { action: "approve", target: "b" }).group;
}
const cost = {
  method:"equal",
  action: "expense",
  name: "Hotel",
  weights: [1, 1],
  by: 0,
  amount: 100001,
  date: "2026-12-30",
};
test("Only members can post, only owner may record expenses on another member's behalf", () => {
  const g = setup();
  assert.throws(() => change(g, "c", cost));
  assert.throws(() => change(g, "b", cost));
  assert.throws(() => change(g, "a", { ...cost, weights: [0, 0] }));
  assert.throws(() => change(g, "a", { ...cost, date: "2026-02-30" }));
  const { group } = change(g, "a", cost);
  assert.equal(balance(group).rows[0].net, 50000);
  const remove = { action: "remove", target: group.expenses[0].id };
  assert.throws(() => change(group, "b", remove));
  assert.equal(balance(change(group, "a", remove).group).total, 0);
});
test("Settlement locks spending, unlimited groups start a fresh cycle", () => {
  const g = change(setup(), "a", cost).group;
  const settling = change(g, "a", { action: "settle" }).group;
  const report = { action: "report", index: 0 },
    confirm = { action: "confirm", index: 0 };
  assert.throws(() => change(settling, "a", report));
  const pending = change(settling, "b", report).group;
  assert.throws(() => change(pending, "b", confirm));
  assert.throws(() => change(pending, "a", cost));
  const paid = change(pending, "a", confirm).group;
  assert.equal(paid.stage, "active");
  assert.equal(balance(paid).total, 0);
  assert.equal(paid.expenses.length, 1);
  assert.equal(paid.payments.length, 1);
  assert.throws(() => change(paid, "a", {action:"remove",target:paid.expenses[0].id}));
  const more = change(paid, "a", cost).group;
  assert.equal(balance(more).rows[0].net, 50000);
  assert.throws(() => change(paid, "a", confirm));
});

test("A claim preserves the unlinked participant balance", () => {
  const make = { action: "create", alias: "A", name: "Trip" };
  assert.throws(() => change(null, "a", make));
  assert.throws(() => change(null, "a", { ...make, names: "a" }));
  const roster = change(null, "a", { ...make, names: "B" }).group;
  const before = change(roster, "a", cost).group;
  const pending = change(before, "user2", {
    action: "join",
    code: before.invite,
    alias: "b",
  }).group;
  assert.throws(() =>
    change(pending, "user3", {
      action: "join",
      code: before.invite,
      alias: "B",
    }),
  );
  const claimed = change(pending, "a", {
    action: "approve",
    target: "user2",
  }).group;
  assert.equal(claimed.members[1].id, "user2");
  assert.deepEqual(balance(before), balance(claimed));
});
test("Item weights must match selections", () => {
  const g = setup(),
    items = [{ name: "Hotel", amount: 80000, who: [true, false] }];
  assert.throws(() => change(g, "a", { ...cost, method:"scan", items }));
  assert.deepEqual(
    change(g, "a", { ...cost, method:"scan", items, weights: [80000, 0] }).group.expenses[0]
      .parts,
    [100001, 0],
  );
});
test("Only owners add unique names and earlier bills stay unchanged",()=>{
  const g=change(setup(),"a",cost).group;
  const add={action:"addMember",names:"Nara, Raka"};
  assert.throws(()=>change(g,"b",add));
  assert.throws(()=>change(g,"a",{...add,names:"Raka,raka"}));
  const next=change(g,"a",add).group;
  assert.deepEqual(next.people,["A","B","Nara","Raka"]);
  assert.equal(balance(next).rows[2].net,0);
  assert.deepEqual(next.expenses,g.expenses);
  const request=change(next,"n",{action:"join",alias:"Nara",code:g.invite});
  const updated=change(request.group,"a",{action:"approve",target:"n"}).group;
  assert.equal(updated.members[2].id,"n");
  assert.equal(updated.people.length,4);
  const custom=change(updated,"a",{...cost,method:"nominal",amount:100000,weights:[10000,25000,65000,0]}).group;
  assert.deepEqual(custom.expenses[0].parts,[10000,25000,65000,0]);
});

test("Nominal exact per participant is enforced before saving",()=>{
 const input={...cost,method:"nominal",amount:120000,weights:[45000,75000]};
 const g=setup()
 assert.deepEqual(change(g,"a",input).group.expenses[0].parts,input.weights)
 for(const amount of [119999,120001])assert.throws(()=>change(g,"a",{...input,amount}),/harus sama/)
})
test("Equal scans distribute rounding across the entire receipt",()=>{
 const items=[1,2].map(i=>({name:"Item "+i,amount:10001,who:[true,true]}))
 const next=change(setup(),"a",{...cost,method:"scan",amount:20002,weights:[10002,10000],items}).group
 assert.deepEqual(next.expenses[0].parts,[10001,10001])
})

test("Dated trips finish after the final confirmation and retain their records", () => {
  let g = change(setup(), "a", {
    action: "editGroup", name: "Trip", start: "2026-12-29", end: "2026-12-31",
  }).group;
  g = change(g, "a", cost).group;
  g = change(g, "a", { action: "settle" }).group;
  assert.throws(() => change(g, "a", cost));
  g = change(g, "b", { action: "report", index: 0 }).group;
  g = change(g, "a", { action: "confirm", index: 0 }).group;
  assert.equal(g.stage, "done");
  assert.equal(g.payments.length, 1);
  assert.throws(() => change(g, "a", cost));
});

test("Unlimited groups with a zero balance close only the current cycle", () => {
  let g = change(setup(), "a", {...cost,weights:[1,0]}).group;
  g = change(g, "a", {action:"settle"}).group;
  assert.equal(g.stage,"active");
  assert.equal(g.expenses.length,1);
  assert.equal(balance(g).total,0);
  assert.equal(balance(change(g, "a", cost).group).total,cost.amount);
});
