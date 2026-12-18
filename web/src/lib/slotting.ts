/**
 * Picks the bin for one box by weighted scoring. Hard rules first (handling type, room),
 * then each remaining bin is marked out of 100. No model or outside service is involved.
 */
import type { WarehouseLayout } from "./warehouse-layout";

export const WEIGHTS = { same: 35, distance: 25, weight: 20, space: 20 } as const;

/** A box this heavy or heavier belongs on the bottom shelf. */
const HEAVY_KG = 20;
/** Dispatches in the last 30 days that make a product count as fast moving. */
const FAST_PICKS = 5;

export interface SlotBin {
  id: string;
  code: string;
  rack: string;
  shelf: string;
  capacity: number;
  /** Stock in the bin, not counting the box being placed. */
  occupied: number;
  zoneId: string | null;
  handlingType: string;
}

export interface SlotBox {
  quantity: number;
  /** Null when the product has no weight recorded. */
  weightKg: number | null;
  storageType: string;
  /** Dispatches of this product in the last 30 days. */
  recentPicks: number;
  /** Bins already holding checked-in boxes of this product. */
  sameBins: Array<{ id: string; rack: string; zoneId: string | null }>;
}

export interface Suggestion {
  locationId: string;
  code: string;
  score: number;
  parts: Record<keyof typeof WEIGHTS, number>;
  reasons: string[];
}

const KG_PER: Record<string, number> = { kg: 1, g: 0.001, ton: 1000, l: 1, ml: 0.001 };

/** Weight of a full box, from the stock unit if it is a measure, else the product's weight. */
export function boxWeightKg(
  quantity: number,
  unitOfMeasure: string,
  weight: number | null,
  weightUnit: string
): number | null {
  const measured = KG_PER[unitOfMeasure.toLowerCase()];
  if (measured) return quantity * measured;
  const each = KG_PER[weightUnit.toLowerCase()];
  return weight && each ? quantity * weight * each : null;
}

/** How far each rack is from the door on the floor map, 0 (nearest) to 1 (farthest). */
function rackDistances(layout: WarehouseLayout | null): Map<string, number> {
  if (!layout) return new Map();
  const centre = (e: { x: number; y: number; w: number; h: number }) => ({
    x: (e.x + e.w / 2) * layout.aspect,
    y: e.y + e.h / 2,
  });
  const marked =
    layout.elements.find((e) => e.type === "entrance") ??
    layout.elements.find((e) => e.type === "dock");
  if (!marked) return new Map();
  const door = centre(marked);
  const metres = layout.elements.map((e) => {
    const c = centre(e);
    return [e.label, Math.hypot(c.x - door.x, c.y - door.y)] as const;
  });
  const all = metres.map(([, d]) => d);
  const near = Math.min(...all);
  const span = Math.max(...all) - near;
  return new Map(metres.map(([label, d]) => [label, span ? (d - near) / span : 0]));
}

const level = (shelf: string) => Number(/\d+/.exec(shelf)?.[0] ?? 1);

/** Every bin the box may go in, best first. */
export function rankBins(
  box: SlotBox,
  bins: SlotBin[],
  layout: WarehouseLayout | null
): Suggestion[] {
  const allowed = bins.filter(
    (b) => b.handlingType === box.storageType && b.capacity - b.occupied >= box.quantity
  );
  const topShelf = new Map<string, number>();
  for (const b of bins) {
    topShelf.set(b.rack, Math.max(topShelf.get(b.rack) ?? 1, level(b.shelf)));
  }
  const distances = rackDistances(layout);
  const heaviness = box.weightKg === null ? null : Math.min(1, box.weightKg / HEAVY_KG);
  const demand = Math.min(1, box.recentPicks / FAST_PICKS);

  return allowed
    .map((bin) => {
      const same = box.sameBins.some((s) => s.id === bin.id)
        ? 1
        : box.sameBins.some((s) => s.rack === bin.rack)
          ? 0.7
          : box.sameBins.some((s) => s.zoneId === bin.zoneId)
            ? 0.3
            : 0;
      // Fast movers score near the door, slow movers away from it.
      const far = distances.get(bin.rack);
      const distance = far === undefined ? 0.5 : demand * (1 - far) + (1 - demand) * far;
      // Shelf 1 is the floor level; heavy boxes want it, light ones can go up.
      const shelves = topShelf.get(bin.rack)!;
      const height = shelves > 1 ? (level(bin.shelf) - 1) / (shelves - 1) : 0;
      const weight = heaviness === null ? 0.5 : 1 - Math.abs(height - (1 - heaviness));
      const space = (bin.occupied + box.quantity) / bin.capacity;

      const parts = {
        same: Math.round(same * WEIGHTS.same),
        distance: Math.round(distance * WEIGHTS.distance),
        weight: Math.round(weight * WEIGHTS.weight),
        space: Math.round(space * WEIGHTS.space),
      };
      const reasons: string[] = [];
      if (same === 1) reasons.push("This product is already in this bin");
      else if (same === 0.7) reasons.push("This product is on the same rack");
      else if (same === 0.3) reasons.push("This product is in the same zone");
      if (far !== undefined && distance >= 0.7) {
        reasons.push(demand >= 0.5 ? "Near the door for quick picking" : "Away from the door");
      }
      if (heaviness !== null && heaviness >= 0.5 && height === 0) {
        reasons.push("Bottom shelf, safer for a heavy box");
      }
      if (!reasons.length) reasons.push("Best free space for this box");

      return {
        locationId: bin.id,
        code: bin.code,
        score: parts.same + parts.distance + parts.weight + parts.space,
        parts,
        reasons,
      };
    })
    .sort((a, b) => b.score - a.score || a.code.localeCompare(b.code, undefined, { numeric: true }));
}
