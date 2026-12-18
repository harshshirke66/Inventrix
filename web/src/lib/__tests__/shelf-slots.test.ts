import { test } from "node:test";
import assert from "node:assert/strict";
import { slotsByRack } from "../shelf-slots";

test("counts checked-in and waiting boxes in their shelf position", () => {
  const slots = slotsByRack([
    {
      code: "STD-R1-S2-B3",
      rack: "R1",
      shelf: "S2",
      bin: "B3",
      occupied: 25,
      inventory: [{ quantity: 25, product: { id: "p", name: "Soap" } }],
      boxes: [
        { quantity: 10, scannedAt: "2026-12-18T10:00:00Z", productId: "p" },
        { quantity: 10, scannedAt: null, productId: "p" },
      ],
    },
  ]);

  assert.deepEqual(slots.R1, [
    {
      code: "STD-R1-S2-B3",
      shelf: 2,
      bin: 3,
      checked: 1,
      waiting: 1,
      loose: true,
      contents: ["Soap × 25"],
    },
  ]);
});
