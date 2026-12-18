import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ean13CheckDigit, generateBarcode, generateSku } from "../product-codes";

describe("Product codes", () => {
  it("computes the EAN-13 check digit", () => {
    assert.equal(ean13CheckDigit("400638133393"), 1);
    assert.equal(ean13CheckDigit("590123412345"), 7);
  });

  it("generates valid in-house barcodes and SKUs", () => {
    const code = generateBarcode();
    assert.match(code, /^2\d{12}$/);
    assert.equal(ean13CheckDigit(code.slice(0, 12)), Number(code[12]));
    assert.match(generateSku(), /^SKU-\d{6}$/);
  });
});
