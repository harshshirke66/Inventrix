import assert from "node:assert/strict";
import { test } from "node:test";
import { describeQuantity } from "../packing";

test("an order line reads in packs when it was ordered in packs", () => {
  const line = { quantity: 960, unit: "UNIT", boxSize: null, packType: null, packInner: null };
  assert.equal(describeQuantity(line), "960 UNIT");
  assert.equal(
    describeQuantity({ ...line, boxSize: 480, packType: "PALLET", packInner: 40 }),
    "960 UNIT (2 pallets × 480, 40 boxes per pallet)"
  );
  assert.equal(
    describeQuantity({ ...line, quantity: 50, unit: "kg", boxSize: 50, packType: "BAG" }),
    "50 kg (1 bag × 50)"
  );
});
