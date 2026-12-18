import assert from "node:assert/strict";
import { test } from "node:test";
import { rankBins, type ScoreBin } from "../misplaced-score";

const bin = (id: string, rack: string, n: number, x: number, held: string[] = []): ScoreBin => ({
  id,
  code: id,
  rack,
  shelf: "S1",
  bin: `B${n}`,
  x,
  y: 10,
  held,
  waiting: 0,
});

const base = {
  productId: "milk",
  expectedBinId: "home",
  checkedBinIds: [] as string[],
  bins: [
    bin("home", "R1", 1, 10, ["milk"]),
    bin("beside", "R1", 2, 10),
    bin("far", "R9", 1, 90),
    bin("farSimilar", "R8", 1, 80, ["milk2"]),
  ],
  products: [
    { id: "milk", name: "Amul Milk 1L", category: "dairy" },
    { id: "milk2", name: "Amul Milk 2L", category: "dairy" },
  ],
  movements: [],
  mixUps: [],
};

test("looks next door first and never suggests the bin already found empty", () => {
  const ranked = rankBins(base);
  assert.equal(ranked[0]!.binId, "beside");
  assert.ok(!ranked.some((s) => s.binId === "home"));
});

test("a checked bin drops out and a similar product moves up", () => {
  const ranked = rankBins({ ...base, checkedBinIds: ["beside"] });
  assert.equal(ranked[0]!.binId, "farSimilar");
  assert.ok(!ranked.some((s) => s.binId === "beside"));
});

test("a bin the same person visited just after moving it rises", () => {
  const at = new Date("2026-01-01T10:00:00Z");
  const move = (productId: string, binId: string, minutes: number) => ({
    at: new Date(at.getTime() + minutes * 60_000),
    productId,
    personId: "u",
    person: "Asha",
    binId,
  });
  const ranked = rankBins({ ...base, movements: [move("milk", "home", 0), move("x", "far", 1)] });
  const far = ranked.find((s) => s.binId === "far")!;
  assert.ok(far.score > ranked.find((s) => s.binId === "farSimilar")!.score);
  assert.match(far.reasons.join(), /Asha/);
});
