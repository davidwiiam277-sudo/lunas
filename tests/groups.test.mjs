import test from "node:test";
import assert from "node:assert/strict";
import { change, balance } from "../src/features/groups/model.ts";

function setup() {
  const { group } = change(null, "a", {
    action: "create",
    name: "Liburan",
    alias: "A",
  });
  const joined = change(group, "b", {
    action: "join",
    code: group.invite,
    alias: "B",
  });
  assert.deepEqual(joined.audience, ["a", "b"]);
  assert.throws(() =>
    change(joined.group, "b", { action: "approve", target: "b" }),
  );
  return change(joined.group, "a", { action: "approve", target: "b" }).group;
}
const cost = {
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
test("Recipient reviews transfer once, later expenses remain open", () => {
  const g = change(setup(), "a", cost).group;
  const settling = change(g, "a", { action: "settle" }).group;
  const report = { action: "report", index: 0 },
    confirm = { action: "confirm", index: 0 };
  assert.throws(() => change(settling, "a", report));
  const pending = change(settling, "b", report).group;
  assert.throws(() => change(pending, "b", confirm));
  const more = change(pending, "a", cost).group;
  const paid = change(more, "a", confirm).group;
  assert.equal(balance(paid).rows[0].net, 50000);
  assert.throws(() => change(paid, "a", confirm));
});
