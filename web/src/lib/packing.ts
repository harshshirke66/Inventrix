/** How goods are packed on an order. A line with no pack type is loose. */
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

/** "960 UNIT (2 pallets × 480, 40 boxes per pallet)". `boxSize` is units in one pack. */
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

/** Part of a line in the words people use: "3 boxes (45 UNIT)", or "45 UNIT" when loose. */
export function describeAmount(
  units: number,
  line: { unit: string; boxSize: number | null; packType: string | null }
) {
  const plain = `${units} ${line.unit}`;
  if (!line.boxSize || units % line.boxSize !== 0) return plain;
  const count = units / line.boxSize;
  return `${count} ${packName(line.packType, count)} (${plain})`;
}
