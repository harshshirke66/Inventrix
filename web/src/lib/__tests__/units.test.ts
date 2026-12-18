import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { toBaseQuantity, unitsFor } from "../units";

describe("Stock units", () => {
  it("converts within a family and keeps whole numbers only", () => {
    assert.equal(toBaseQuantity(2.5, "ton", "kg"), 2500);
    assert.equal(toBaseQuantity(3000, "ml", "L"), 3);
    assert.equal(toBaseQuantity(5, "kg", "KG"), 5);
    assert.equal(toBaseQuantity(500, "g", "kg"), null);
    assert.equal(toBaseQuantity(1.5, "BOX", "BOX"), null);
    assert.equal(toBaseQuantity(1, "L", "kg"), null);
  });

  it("offers only compatible units", () => {
    assert.deepEqual(unitsFor("kg"), ["g", "kg", "ton"]);
    assert.deepEqual(unitsFor("UNIT"), ["UNIT"]);
  });
});
