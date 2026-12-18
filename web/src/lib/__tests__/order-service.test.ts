import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createOrderAndReserve,
  confirmPickingTask,
  scoreStorageLocations,
  OrderError,
} from "../order-service";

describe("Order & Picking Validation", () => {
  it("rejects empty order items", async () => {
    await assert.rejects(
      () =>
        createOrderAndReserve({
          customerName: "Acme Corp",
          warehouseId: "wh-1",
          items: [],
          createdById: "user-1",
          orgId: "org-1",
        }),
      (err: unknown) => err instanceof OrderError && err.statusCode === 400
    );
  });

  it("rejects non-positive picked quantity", async () => {
    await assert.rejects(
      () => confirmPickingTask("task-1", 0, "user-1", "org-1"),
      (err: unknown) => err instanceof OrderError && err.statusCode === 400
    );
  });
});

describe("Storage Location Recommendation", () => {
  it("ranks co-located bins with sufficient capacity highest and filters full bins", () => {
    const ranked = scoreStorageLocations(
      [
        {
          id: "loc-full",
          code: "A-01-01",
          capacity: 50,
          occupied: 45,
          pickingFrequency: 10,
          hasSameProduct: true,
        },
        {
          id: "loc-empty",
          code: "B-01-01",
          capacity: 100,
          occupied: 10,
          pickingFrequency: 2,
          hasSameProduct: false,
        },
        {
          id: "loc-colocated",
          code: "C-01-01",
          capacity: 100,
          occupied: 40,
          pickingFrequency: 5,
          hasSameProduct: true,
        },
      ],
      20
    );

    assert.equal(ranked.length, 2);
    assert.equal(ranked[0]?.locationId, "loc-colocated");
    assert.equal(ranked[0]?.sameProductPresent, true);
  });
});
