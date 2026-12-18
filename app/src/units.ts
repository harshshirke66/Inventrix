/** Units offered when a product has no stock yet and its counting unit can still be chosen. */
export const STOCK_UNITS = ["UNIT", "BOX", "CARTON", "PACKET", "kg", "g", "ton", "L", "ml"];

/** Families of units that convert into each other, as multiples of the smallest one. */
const FAMILIES: Array<Record<string, number>> = [
  { g: 1, kg: 1000, ton: 1_000_000 },
  { ml: 1, L: 1000 },
];

const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase();

/** The units a quantity may be typed in for a product counted in `base`. */
export function unitsFor(base: string): string[] {
  const family = FAMILIES.find((f) => Object.keys(f).some(same(base)));
  return family ? Object.keys(family) : [base];
}

/**
 * Converts a typed quantity into the product's unit. Stock is kept in whole numbers, so this
 * returns null when the result would have a fraction.
 */
export function toBaseQuantity(quantity: number, unit: string, base: string): number | null {
  let result = quantity;
  if (!same(unit)(base)) {
    const family = FAMILIES.find((f) => Object.keys(f).some(same(base)));
    const from = family && Object.entries(family).find(([u]) => same(u)(unit))?.[1];
    const to = family && Object.entries(family).find(([u]) => same(u)(base))?.[1];
    if (!from || !to) return null;
    result = (quantity * from) / to;
  }
  return Math.abs(result - Math.round(result)) < 1e-6 ? Math.round(result) : null;
}
