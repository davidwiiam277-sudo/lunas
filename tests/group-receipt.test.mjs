import test from "node:test";
import assert from "node:assert/strict";
import { computeReceipt } from "../src/features/groups/receipt.ts";
const fixed = (value) => ({ mode: "fixed", value });
const receipt = {
  taxTreatment: "excluded",
  tax: fixed(18275),
  serviceCharge: fixed(12750),
  discount: fixed(30000),
};
test("Discount, service and tax agree with the restaurant receipt", () => {
  assert.equal(computeReceipt(receipt, 200000).expected, 201025);
});
test("Included taxes stay included when correcting item prices", () => {
  const d = {
    ...receipt,
    taxTreatment: "included",
    serviceCharge: { mode: "percentage", value: 5 },
  };
  assert.equal(computeReceipt(d, 200000).expected, 180000);
  assert.equal(computeReceipt(d, 150000).expected, 127500);
});
