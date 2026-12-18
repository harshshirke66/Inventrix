// The same packaging rules as the website's lib/packing.ts.
import { toBaseQuantity } from "./units";

export const PACK_TYPES = ["BOX", "BAG", "DRUM", "PALLET"] as const;
export type PackType = (typeof PACK_TYPES)[number];

const NAMES: Record<PackType, [string, string]> = {
  BOX: ["box", "boxes"],
  BAG: ["bag", "bags"],
  DRUM: ["drum", "drums"],
  PALLET: ["pallet", "pallets"],
};

export const packName = (type: string | null, count: number) =>
  (NAMES[type as PackType] ?? NAMES.BOX)[count === 1 ? 0 : 1];

export function describeQuantity(line: {
  quantity: number;
  unit: string;
  boxSize: number | null;
  packType: string | null;
  packInner: number | null;
}) {
  const total = `${line.quantity} ${line.unit}`;
  if (!line.boxSize) return total;
  const count = line.quantity / line.boxSize;
  const inner = line.packInner ? `, ${line.packInner} boxes per pallet` : "";
  return `${total} (${count} ${packName(line.packType, count)} × ${line.boxSize}${inner})`;
}

/** What is being typed for one product on a new order. */
export interface Line {
  pack: PackType | "LOOSE";
  /** Packs ordered, or the loose quantity. */
  count: string;
  /** How much one box, bag or drum holds. */
  contents: string;
  /** Boxes stacked on one pallet. */
  boxes: string;
  /** The unit the loose quantity or the contents are typed in. */
  unit: string;
}

const isCount = (value: string) => /^[1-9]\d*$/.test(value);

/** The order line in the product's own unit, or null while incomplete or not a whole number. */
export function resolveLine(line: Line, base: string) {
  if (!isCount(line.count)) return null;
  if (line.pack === "LOOSE") {
    const quantity = toBaseQuantity(Number(line.count), line.unit, base);
    return quantity ? { quantity } : null;
  }
  const contents = Number(line.contents);
  const each = contents > 0 ? toBaseQuantity(contents, line.unit, base) : null;
  const pallet = line.pack === "PALLET";
  if (!each || (pallet && !isCount(line.boxes))) return null;
  const boxSize = pallet ? each * Number(line.boxes) : each;
  return {
    quantity: Number(line.count) * boxSize,
    packType: line.pack,
    boxSize,
    ...(pallet ? { packInner: Number(line.boxes) } : {}),
  };
}
