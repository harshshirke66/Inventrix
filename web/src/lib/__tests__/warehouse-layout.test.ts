import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLayoutBins,
  countLayoutBins,
  layoutProblem,
  normalizeLayout,
} from "../warehouse-layout";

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
});
