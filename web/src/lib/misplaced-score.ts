/** Ranks the bins where a missing item is most likely to be, from what is known about each. */

export interface ScoreBin {
  id: string;
  code: string;
  rack: string;
  shelf: string;
  bin: string;
  /** Centre of the rack on the floor map, in percent. */
  x: number;
  y: number;
  /** Products recorded in this bin. */
  held: string[];
  /** Boxes recorded here that nobody has checked in. */
  waiting: number;
}

export interface ScoreProduct {
  id: string;
  name: string;
  category: string | null;
}

export interface ScoreMovement {
  at: Date;
  productId: string;
  personId: string | null;
  person: string;
  binId: string;
}

export interface Suggestion {
  binId: string;
  code: string;
  rack: string;
  /** 0 to 100. A ranking aid, not a probability. */
  score: number;
  reasons: string[];
}

const WEIGHTS = { near: 0.4, session: 0.3, lookalike: 0.2, unchecked: 0.1 };
const SESSION_MINUTES = 10;

/** Steps between two bins: along the shelves in one rack, across the floor between racks. */
export function binDistance(a: ScoreBin, b: ScoreBin): number {
  if (a.rack === b.rack) {
    const step = (v: string) => Number(v.replace(/\D/g, "")) || 0;
    return Math.abs(step(a.shelf) - step(b.shelf)) + Math.abs(step(a.bin) - step(b.bin));
  }
  return 3 + Math.hypot(a.x - b.x, a.y - b.y) / 10;
}

/** How easily two products are mistaken for each other, 0 to 1, from their names. */
export function likeness(a: ScoreProduct, b: ScoreProduct): number {
  const words = (p: ScoreProduct) => new Set(p.name.toLowerCase().split(/\s+/).filter(Boolean));
  const left = words(a);
  const right = words(b);
  const shared = [...left].filter((w) => right.has(w)).length;
  const overlap = shared / (new Set([...left, ...right]).size || 1);
  return Math.min(1, overlap + (a.category && a.category === b.category ? 0.25 : 0));
}

export function rankBins(input: {
  productId: string;
  expectedBinId: string;
  checkedBinIds: string[];
  bins: ScoreBin[];
  products: ScoreProduct[];
  movements: ScoreMovement[];
  /** Pairs that have been mixed up before. */
  mixUps: Array<{ a: string; b: string; weight: number }>;
  limit?: number;
}): Suggestion[] {
  const expected = input.bins.find((b) => b.id === input.expectedBinId);
  if (!expected) return [];
  const products = new Map(input.products.map((p) => [p.id, p]));
  const missing = products.get(input.productId);

  // Where else the last person to move this product was, around the same time.
  const last = input.movements
    .filter((m) => m.productId === input.productId)
    .sort((a, b) => b.at.getTime() - a.at.getTime())[0];
  const visited = new Map<string, number>();
  if (last?.personId) {
    for (const m of input.movements) {
      if (m.personId !== last.personId) continue;
      const minutes = Math.abs(m.at.getTime() - last.at.getTime()) / 60_000;
      if (minutes <= SESSION_MINUTES && minutes < (visited.get(m.binId) ?? Infinity)) {
        visited.set(m.binId, minutes);
      }
    }
  }

  const mixedUp = new Map<string, number>();
  for (const { a, b, weight } of input.mixUps) {
    if (a === input.productId) mixedUp.set(b, weight);
    if (b === input.productId) mixedUp.set(a, weight);
  }

  const skip = new Set([input.expectedBinId, ...input.checkedBinIds]);
  return input.bins
    .filter((bin) => !skip.has(bin.id))
    .map((bin) => {
      const reasons: string[] = [];
      const distance = binDistance(expected, bin);
      const near = Math.exp(-0.45 * Math.max(0, distance - 1));
      if (distance <= 2) reasons.push(`Right next to ${expected.code}`);
      else if (bin.rack === expected.rack) reasons.push(`Same rack as ${expected.code}`);

      const minutes = visited.get(bin.id);
      const session = minutes === undefined ? 0 : Math.max(0.35, 1 - minutes / 12);
      if (minutes !== undefined) {
        reasons.push(`${last!.person} was here ${Math.round(minutes)} min apart from moving it`);
      }

      let lookalike = 0;
      let similar = "";
      for (const id of bin.held) {
        const other = products.get(id);
        if (!other || !missing || id === input.productId) continue;
        const value = Math.max(
          Math.min(1, (mixedUp.get(id) ?? 0) / 3),
          0.7 * likeness(missing, other)
        );
        if (value > lookalike) [lookalike, similar] = [value, other.name];
      }
      if (lookalike >= 0.3) reasons.push(`Holds a similar product: ${similar}`);

      if (bin.waiting) reasons.push(`${bin.waiting} box(es) here never checked in`);

      const score =
        WEIGHTS.near * near +
        WEIGHTS.session * session +
        WEIGHTS.lookalike * lookalike +
        WEIGHTS.unchecked * Math.min(1, bin.waiting * 0.25);
      return { bin, distance, score: Math.round(score * 100), reasons };
    })
    .sort((a, b) => b.score - a.score || a.distance - b.distance)
    .slice(0, input.limit ?? 5)
    .map(({ bin, score, reasons }) => ({
      binId: bin.id,
      code: bin.code,
      rack: bin.rack,
      score,
      reasons,
    }));
}
