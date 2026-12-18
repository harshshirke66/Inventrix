import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { boxWeightKg, rankBins, type SlotBin, type SlotBox } from "../slotting";
import type { WarehouseLayout } from "../warehouse-layout";

const bin = (id: string, extra: Partial<SlotBin> = {}): SlotBin => ({
  id,
  code: id,
  rack: "R1",
  shelf: "S1",
  capacity: 100,
  occupied: 0,
  zoneId: "std",
  handlingType: "STANDARD",
  ...extra,
});

const box: SlotBox = {
  quantity: 10,
  weightKg: null,
  storageType: "STANDARD",
  recentPicks: 0,
  sameBins: [],
};

const element = (type: "rack" | "entrance", label: string, x: number) => ({
  id: label,
  type,
  label,
  x,
  y: 40,
  w: 5,
  h: 5,
  shelves: 1,
  bins: 1,
});
const layout: WarehouseLayout = {
  aspect: 1,
  elements: [element("entrance", "GATE-1", 0), element("rack", "R1", 20), element("rack", "R2", 80)],
};

describe("Smart slotting", () => {
  it("leaves out full bins and the wrong handling type", () => {
    const ranked = rankBins(
      { ...box, storageType: "COLD" },
      [
        bin("std"),
        bin("full", { handlingType: "COLD", occupied: 95 }),
        bin("cold", { handlingType: "COLD" }),
      ],
      null
    );
    assert.deepEqual(
      ranked.map((r) => r.locationId),
      ["cold"]
    );
  });

  it("keeps a product together", () => {
    const [best] = rankBins(
      { ...box, sameBins: [{ id: "b", rack: "R2", zoneId: "std" }] },
      [bin("a"), bin("b", { rack: "R2" })],
      null
    );
    assert.equal(best!.locationId, "b");
    assert.equal(best!.parts.same, 35);
  });

  it("puts fast movers near the door and slow movers away from it", () => {
    const bins = [bin("near"), bin("far", { rack: "R2" })];
    assert.equal(rankBins({ ...box, recentPicks: 9 }, bins, layout)[0]!.locationId, "near");
    assert.equal(rankBins(box, bins, layout)[0]!.locationId, "far");
  });

  it("puts heavy boxes low and light boxes high", () => {
    const bins = [bin("low"), bin("high", { shelf: "S4" })];
    assert.equal(rankBins({ ...box, weightKg: 30 }, bins, null)[0]!.locationId, "low");
    assert.equal(rankBins({ ...box, weightKg: 0.5 }, bins, null)[0]!.locationId, "high");
  });

  it("works out a box's weight from its unit or the product's weight", () => {
    assert.equal(boxWeightKg(2, "ton", null, "kg"), 2000);
    assert.equal(boxWeightKg(12, "UNIT", 500, "g"), 6);
    assert.equal(boxWeightKg(12, "UNIT", null, "kg"), null);
  });
});
