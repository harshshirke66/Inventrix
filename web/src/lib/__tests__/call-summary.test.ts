import { test } from "node:test";
import assert from "node:assert/strict";
import { dispatchUpdates } from "../call-summary";

const line = {
  id: "a",
  product: "Phone",
  unit: "UNIT",
  quantity: 75,
  dispatchedQty: 0,
  boxSize: 15,
  packType: "BOX",
  packInner: null,
};

test("boxes said on a call become units", () => {
  assert.deepEqual(dispatchUpdates([line], [{ line: 1, amount: 2, in: "packs" }]), [
    { id: "a", dispatched: 30 },
  ]);
});

test("boxes on a pallet line count as the boxes on it", () => {
  const pallet = { ...line, quantity: 960, boxSize: 480, packType: "PALLET", packInner: 40 };
  assert.deepEqual(dispatchUpdates([pallet], [{ line: 1, amount: 10, in: "boxes" }]), [
    { id: "a", dispatched: 120 },
  ]);
});

test("a call never lowers a count, exceeds the order or invents a line", () => {
  const sent = { ...line, dispatchedQty: 45 };
  for (const said of [
    { line: 1, amount: 2, in: "packs" as const },
    { line: 1, amount: 9, in: "packs" as const },
    { line: 2, amount: 1, in: "units" as const },
  ]) {
    assert.deepEqual(dispatchUpdates([sent], [said]), []);
  }
});
