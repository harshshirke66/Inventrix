import { test } from "node:test";
import assert from "node:assert/strict";
import { canonical, hashProof } from "../proofs";

const proof = {
  orderId: "o1",
  kind: "dispatch",
  ref: null,
  data: { poNumber: "PO-1", items: [{ sku: "P-1", quantity: 30, unitPrice: 10 }] },
  prevHash: null,
};

test("the same facts hash alike whatever order their keys come back in", () => {
  assert.equal(canonical({ b: 1, a: [{ d: 2, c: null }] }), '{"a":[{"c":null,"d":2}],"b":1}');
  const reordered = {
    ...proof,
    data: { items: [{ unitPrice: 10, quantity: 30, sku: "P-1" }], poNumber: "PO-1" },
  };
  assert.equal(hashProof(reordered), hashProof(proof));
});

test("changing a quantity or the link before it changes the hash", () => {
  const edited = { ...proof, data: { ...proof.data, items: [{ sku: "P-1", quantity: 75, unitPrice: 10 }] } };
  assert.notEqual(hashProof(edited), hashProof(proof));
  assert.notEqual(hashProof({ ...proof, prevHash: "abc" }), hashProof(proof));
});
