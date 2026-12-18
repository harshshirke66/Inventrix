import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateSku } from "../product-codes";

describe("Product codes", () => {
  it("generates a six digit SKU", () => {
    assert.match(generateSku(), /^SKU-\d{6}$/);
  });
});
