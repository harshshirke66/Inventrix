import { MAX_AUTO_BINS } from "./onboarding-service";

export const ELEMENT_TYPES = [
  "rack",
  "cold",
  "hazmat",
  "high_value",
  "dock",
  "office",
  "entrance",
] as const;

export type ElementType = (typeof ELEMENT_TYPES)[number];

export interface LayoutElement {
  id: string;
  type: ElementType;
  label: string;
  /** Position and size as percentages of the floor (0-100). */
  x: number;
  y: number;
  w: number;
  h: number;
  shelves: number;
  bins: number;
}

export interface WarehouseLayout {
  /** Floor width divided by floor depth. */
  aspect: number;
  elements: LayoutElement[];
}

export const MAX_ELEMENTS = 200;

export const STORAGE_ZONES = {
  rack: { code: "STD", name: "General Storage", handlingType: "STANDARD", prefix: "R" },
  cold: { code: "COLD", name: "Cold Storage & Fridges", handlingType: "COLD", prefix: "FRIDGE-" },
  hazmat: { code: "HAZ", name: "Hazardous Materials", handlingType: "HAZMAT", prefix: "H" },
  high_value: { code: "HV", name: "High-Value Secured", handlingType: "HIGH_VALUE", prefix: "V" },
} as const;

export type StorageType = keyof typeof STORAGE_ZONES;

const OTHER_PREFIX = { dock: "DOCK-", office: "OFFICE-", entrance: "GATE-" } as const;

export function isStorage(type: ElementType): type is StorageType {
  return type in STORAGE_ZONES;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const round = (n: number) => Math.round(n * 10) / 10;

export function nextLabel(type: ElementType, elements: LayoutElement[]): string {
  const prefix = isStorage(type) ? STORAGE_ZONES[type].prefix : OTHER_PREFIX[type];
  const used = new Set(elements.map((e) => e.label));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/**
 * Turns untrusted vision-model output into a valid layout. Elements are numbered
 * top-to-bottom, left-to-right so rack numbers follow the walking order.
 */
export function normalizeLayout(raw: unknown): WarehouseLayout {
  const input = (raw ?? {}) as { aspect?: unknown; elements?: unknown };
  const list = Array.isArray(input.elements) ? input.elements : [];

  const cleaned: Array<Omit<LayoutElement, "id" | "label">> = [];
  for (const item of list) {
    if (cleaned.length >= MAX_ELEMENTS) break;
    const e = (item ?? {}) as Record<string, unknown>;
    const type = ELEMENT_TYPES.find((t) => t === e.type);
    if (!type) continue;
    const w = round(clamp(e.w, 2, 100, 10));
    const h = round(clamp(e.h, 2, 100, 10));
    cleaned.push({
      type,
      w,
      h,
      x: round(clamp(e.x, 0, 100 - w, 0)),
      y: round(clamp(e.y, 0, 100 - h, 0)),
      shelves: Math.round(clamp(e.shelves, 1, 20, type === "cold" ? 1 : 4)),
      bins: Math.round(clamp(e.bins, 1, 20, type === "cold" ? 1 : 3)),
    });
  }

  cleaned.sort((a, b) => a.y - b.y || a.x - b.x);

  const elements: LayoutElement[] = [];
  cleaned.forEach((e, i) => {
    elements.push({ ...e, id: `el-${i + 1}`, label: nextLabel(e.type, elements) });
  });

  return { aspect: clamp(input.aspect, 0.4, 3, 1.5), elements };
}

export function countLayoutBins(layout: WarehouseLayout): number {
  return layout.elements.reduce(
    (sum, e) => sum + (isStorage(e.type) ? e.shelves * e.bins : 0),
    0
  );
}

/** Returns why a layout cannot be provisioned, or null when it can. */
export function layoutProblem(layout: WarehouseLayout): string | null {
  const storage = layout.elements.filter((e) => isStorage(e.type));
  if (!storage.length) return "Add at least one rack or fridge to the map.";
  if (new Set(storage.map((e) => e.label)).size !== storage.length) {
    return "Rack labels must be unique.";
  }
  const total = countLayoutBins(layout);
  if (total > MAX_AUTO_BINS) {
    return `This layout needs ${total} bins; the limit is ${MAX_AUTO_BINS}. Reduce shelves or bins.`;
  }
  return null;
}

export function buildLayoutBins(
  layout: WarehouseLayout,
  capacity: number,
  coldCapacity: number
) {
  return layout.elements.flatMap((e) => {
    if (!isStorage(e.type)) return [];
    const type = e.type;
    const zone = STORAGE_ZONES[type].code;
    return Array.from({ length: e.shelves }, (_, s) =>
      Array.from({ length: e.bins }, (_, b) => ({
        type,
        code: `${zone}-${e.label}-S${s + 1}-B${b + 1}`,
        rack: e.label,
        shelf: `S${s + 1}`,
        bin: `B${b + 1}`,
        capacity: type === "cold" ? coldCapacity : capacity,
      }))
    ).flat();
  });
}
