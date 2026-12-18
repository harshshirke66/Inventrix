import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { executeStockOperation, InventoryError } from "../inventory-service";

describe("Inventory Service Input Validation", () => {
  it("rejects zero or negative quantity for inward/outward operations", async () => {
    await assert.rejects(
      () =>
        executeStockOperation({
          operationId: "op-test-1",
          productId: "prod-1",
          type: "INWARD",
          quantity: 0,
          locationId: "loc-1",
          performedById: "user-1",
          orgId: "org_1",
        }),
      (err: unknown) => err instanceof InventoryError && err.statusCode === 400
    );
  });

  it("rejects negative quantity for adjustment operations", async () => {
    await assert.rejects(
      () =>
        executeStockOperation({
          operationId: "op-test-2",
          productId: "prod-1",
          type: "ADJUSTMENT",
          quantity: -5,
          locationId: "loc-1",
          performedById: "user-1",
          orgId: "org_1",
        }),
      (err: unknown) => err instanceof InventoryError && err.statusCode === 400
    );
  });
});
