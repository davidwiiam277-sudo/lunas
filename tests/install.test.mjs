import test from "node:test";
import assert from "node:assert/strict";
import { allowOffer } from "../src/components/pwa/policy.mjs";
test("First visit allows one contextual reminder, then seven days of quiet", () => {
  const initial = { session: "one", first: true, after: false, at: 0 };
  assert.ok(allowOffer(null, "one", false, 0));
  assert.ok(!allowOffer(initial, "one", false, 1));
  assert.ok(allowOffer(initial, "one", true, 1));
  assert.ok(!allowOffer({ ...initial, after: true }, "one", true, 2));
  assert.ok(!allowOffer(initial, "two", true, 604799999));
  assert.ok(allowOffer(initial, "two", false, 604800000));
  assert.ok(!allowOffer({ ...initial, first: false }, "one", true, 3));
});
