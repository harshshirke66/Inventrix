import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLayoutBins,
  countLayoutBins,
  layoutProblem,
  normalizeLayout,
} from "../warehouse-layout";
import { buildBlocks, paintOrder } from "../floor-3d";

describe("Warehouse floor layout", () => {
  it("cleans model output and numbers racks in walking order", () => {
    const layout = normalizeLayout({
      aspect: "2",
      elements: [
        { type: "rack", x: 60, y: 10, w: 10, h: 30, shelves: 3, bins: 2 },
        { type: "rack", x: 10, y: 10, w: 10, h: 30, shelves: 99, bins: 0 },
        { type: "cold", x: 95, y: 80, w: 20, h: 10 },
        { type: "forklift", x: 1, y: 1, w: 5, h: 5 },
        null,
      ],
    });

    assert.equal(layout.aspect, 2);
    assert.deepEqual(
      layout.elements.map((e) => [e.label, e.x, e.shelves, e.bins]),
      [
        ["R1", 10, 20, 1],
        ["R2", 60, 3, 2],
        ["FRIDGE-1", 80, 1, 1],
      ]
    );
  });

  it("returns an empty layout for unusable input", () => {
    assert.deepEqual(normalizeLayout("nonsense"), { aspect: 1.5, elements: [] });
  });

  it("builds unique bins per storage element with cold capacity", () => {
    const layout = normalizeLayout({
      elements: [
        { type: "rack", x: 0, y: 0, shelves: 2, bins: 2 },
        { type: "cold", x: 50, y: 0 },
        { type: "dock", x: 0, y: 90 },
      ],
    });
    const bins = buildLayoutBins(layout, 100, 40);

    assert.equal(bins.length, countLayoutBins(layout));
    assert.equal(bins.length, 5);
    assert.equal(new Set(bins.map((b) => b.code)).size, 5);
    assert.equal(bins[0]?.code, "STD-R1-S1-B1");
    assert.equal(bins[4]?.code, "COLD-FRIDGE-1-S1-B1");
    assert.equal(bins[4]?.capacity, 40);
    assert.equal(layoutProblem(layout), null);
  });

  it("rejects layouts without storage or over the bin limit", () => {
    assert.match(layoutProblem(normalizeLayout({ elements: [{ type: "dock" }] }))!, /rack/);
    const big = normalizeLayout({
      elements: [
        { type: "rack", shelves: 20, bins: 20 },
        { type: "rack", x: 50, shelves: 20, bins: 20 },
      ],
    });
    assert.match(layoutProblem(big)!, /limit/);
  });

  it("re-bases drawing boxes onto the outer walls", () => {
    const layout = normalizeLayout(
      {
        view: "plan",
        floor: [100, 200, 900, 800],
        elements: [
          { type: "rack", box: [100, 200, 180, 500] },
          { type: "pallet", box: [500, 650, 900, 800], name: "Inspection", bins: 6 },
          { type: "rack", box: [5, 5, 1, 1], x: 50, y: 0, w: 5, h: 5 },
        ],
      },
      1.5
    );
    assert.equal(layout.aspect, 2);
    const [first, , pallet] = layout.elements;
    assert.deepEqual([first!.x, first!.y, first!.w, first!.h], [0, 0, 10, 50]);
    assert.deepEqual(
      [pallet!.label, pallet!.x, pallet!.y, pallet!.w, pallet!.shelves, pallet!.bins],
      ["P1", 50, 75, 50, 1, 6]
    );
    assert.equal(buildLayoutBins(layout, 100, 40).filter((b) => b.type === "pallet").length, 6);
  });

  it("sizes the floor correctly when boxes are scaled by the longer image side", () => {
    // Real model output for a 1248x832 blueprint whose floor is about 2.1 : 1.
    const layout = normalizeLayout(
      { view: "plan", aspect: 2.1, floor: [75, 130, 925, 550], elements: [] },
      1.5
    );
    assert.equal(layout.aspect, 2.02);
  });

  it("paints far blocks first and keeps blocks on the floor when rotated", () => {
    const layout = normalizeLayout({
      aspect: 2,
      elements: [
        { type: "rack", x: 60, y: 10, w: 10, h: 80 },
        { type: "rack", x: 0, y: 0, w: 50, h: 5 },
      ],
    });
    for (let turns = 0; turns < 4; turns++) {
      const { width, depth, blocks } = buildBlocks(layout, turns);
      for (const b of blocks) {
        assert.ok(b.x1 >= 0 && b.y1 >= 0 && b.x2 <= width + 0.01 && b.y2 <= depth + 0.01);
        assert.ok(b.x2 > b.x1 && b.y2 > b.y1);
      }
    }
    const order = paintOrder(buildBlocks(layout, 0).blocks).map((b) => b.element.w);
    assert.deepEqual(order, [50, 10]);
  });
});
