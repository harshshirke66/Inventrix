import { test } from "node:test";
import assert from "node:assert/strict";
import { amountInWords, documentLinks, documentsFor, mayOpen, renderDocument } from "../documents";
import { verifySessionToken } from "../auth";

const order = {
  poNumber: "PO-ABC",
  status: "SENT",
  createdAt: new Date("2026-12-19T05:00:00Z"),
  updatedAt: new Date("2026-12-19T06:00:00Z"),
  deadlineAt: new Date("2026-12-21T00:00:00Z"),
  vendorUpdatedAt: null,
  notes: "<script>x</script>",
  vendorNote: null,
  supplier: { name: "Acme <b>", contactName: null, email: null, phone: null, address: null },
  buyer: { name: "Owner", email: "owner@example.com" },
  items: [
    {
      quantity: 75,
      dispatchedQty: 30,
      unitPrice: 10,
      boxSize: 15,
      packType: "BOX",
      packInner: null,
      product: { sku: "P-1", name: "Phone", unitOfMeasure: "UNIT" },
    },
  ],
};

test("papers appear as the order moves on", () => {
  assert.deepEqual(documentsFor({ status: "SENT", items: [{ dispatchedQty: 0 }] }), ["po"]);
  assert.deepEqual(documentsFor(order), ["po", "challan", "invoice"]);
  assert.deepEqual(documentsFor({ ...order, status: "RECEIVED" }), [
    "po",
    "challan",
    "invoice",
    "grn",
  ]);
});

test("an invoice bills only what was dispatched and escapes names", () => {
  const invoice = renderDocument("invoice", order);
  assert.match(invoice, /INV-ABC/);
  assert.match(invoice, /30 UNIT/);
  assert.match(invoice, /\u20b9300\.00/);
  assert.match(invoice, /Acme &#60;b&#62;/);
  const po = renderDocument("po", order);
  assert.match(po, /\u20b9750\.00/);
  assert.doesNotMatch(po, /<script>x/);
});

test("a document link opens its own order only and cannot sign anyone in", async () => {
  const [link] = await documentLinks({ id: "o1", status: "SENT", items: [] });
  const token = new URL(link!.path, "https://example.com").searchParams.get("t")!;
  assert.equal(await mayOpen(token, "o1"), true);
  assert.equal(await mayOpen(token, "o2"), false);
  assert.equal(await verifySessionToken(token), null);
});

test("a challan carries no prices and an invoice spells its total", () => {
  const challan = renderDocument("challan", order);
  assert.doesNotMatch(challan, /\u20b9/);
  assert.match(challan, /2 boxes/);
  assert.match(renderDocument("invoice", order), /Rupees Three Hundred only/);
  assert.equal(
    amountInWords(125000.5),
    "Rupees One Lakh Twenty Five Thousand and Fifty Paise only"
  );
});
