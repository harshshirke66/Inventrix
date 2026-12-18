import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeReplenishmentQty, rankSupplierQuotations } from "../procurement-service";

describe("Replenishment Detection Math", () => {
  it("returns 0 when effective stock is above threshold", () => {
    assert.equal(computeReplenishmentQty(25, 10, 50, 0), 0);
    assert.equal(computeReplenishmentQty(5, 10, 50, 10), 0);
  });

  it("returns reorderQuantity or deficit when below or at threshold", () => {
    assert.equal(computeReplenishmentQty(10, 10, 50, 0), 50);
    assert.equal(computeReplenishmentQty(0, 100, 50, 0), 100);
  });
});

describe("Supplier Quotation Comparison", () => {
  it("recommends the highest weighted quotation with explainable reason", () => {
    const ranked = rankSupplierQuotations(
      [
        {
          id: "q-expensive-slow",
          supplierId: "s1",
          supplierName: "SlowVendor",
          reliabilityScore: 3.0,
          availableQty: 50,
          unitPrice: 40,
          currency: "USD",
          moq: 10,
          deliveryDays: 14,
          additionalCharges: 20,
        },
        {
          id: "q-best",
          supplierId: "s2",
          supplierName: "FastReliableCo",
          reliabilityScore: 4.8,
          availableQty: 100,
          unitPrice: 22,
          currency: "USD",
          moq: 10,
          deliveryDays: 3,
          additionalCharges: 0,
        },
      ],
      50
    );

    assert.equal(ranked.length, 2);
    assert.equal(ranked[0]?.id, "q-best");
    assert.equal(ranked[0]?.isRecommended, true);
    assert.equal(ranked[1]?.isRecommended, false);
    assert.ok(ranked[0]?.recommendationReason.includes("Top weighted score"));
  });
});
