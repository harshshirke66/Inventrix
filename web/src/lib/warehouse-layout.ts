import { MAX_AUTO_BINS } from "./onboarding-service";

export const ELEMENT_TYPES = [
  "rack",
  "cold",
  "hazmat",
  "high_value",
  "pallet",
  "conveyor",
  "lane",
  "area",
  "dock",
  "office",
  "entrance",
  "forklift",
  "worker",
  "extinguisher",
] as const;

export type ElementType = (typeof ELEMENT_TYPES)[number];

export interface LayoutElement {
  id: string;
  type: ElementType;
  label: string;
  /** What the drawing calls it, e.g. "Work Cell". */
  name?: string;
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
  pallet: { code: "PLT", name: "Pallet / Staging Areas", handlingType: "STANDARD", prefix: "P" },
} as const;

export type StorageType = keyof typeof STORAGE_ZONES;

const OTHER_PREFIX = {
  conveyor: "CONV-",
  lane: "LANE-",
  area: "AREA-",
  dock: "DOCK-",
  office: "OFFICE-",
  entrance: "GATE-",
  forklift: "FORKLIFT-",
  worker: "WORKER-",
  extinguisher: "EXT-",
} as const;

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

type Box = [number, number, number, number];

function toBox(value: unknown): Box | null {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [x1, y1, x2, y2] = value.map((v) => clamp(v, 0, 1000, NaN));
  return x2! > x1! && y2! > y1! ? [x1!, y1!, x2!, y2!] : null;
}

/**
 * Vision models scale the 0-1000 grid either per side or by the longer side of the image.
 * Use whichever reading agrees with the model's own estimate of the floor shape.
 */
function drawingAspect(boxRatio: number, imageAspect: number, estimate: number): number {
  const perSide = boxRatio * imageAspect;
  if (!Number.isFinite(estimate)) return perSide;
  const off = (ratio: number) => Math.abs(Math.log(ratio / estimate));
  return off(boxRatio) < off(perSide) ? boxRatio : perSide;
}

const DEFAULT_SIZE: Partial<Record<ElementType, [number, number]>> = {
  cold: [1, 1],
  pallet: [1, 4],
};

/**
 * Turns untrusted vision-model output into a valid layout. Boxes are given on a 0-1000 grid;
 * for drawings they are re-based onto the outer walls. Elements are numbered row by row,
 * left to right, so rack numbers follow the walking order.
 */
export function normalizeLayout(raw: unknown, imageAspect?: number): WarehouseLayout {
  const input = (raw ?? {}) as {
    aspect?: unknown;
    view?: unknown;
    floor?: unknown;
    elements?: unknown;
  };
  const list = Array.isArray(input.elements) ? input.elements : [];
  const isPlan = input.view === "plan";
  const floor: Box = (isPlan ? toBox(input.floor) : null) ?? [0, 0, 1000, 1000];
  const floorW = floor[2] - floor[0];
  const floorH = floor[3] - floor[1];

  const cleaned: Array<Omit<LayoutElement, "id" | "label">> = [];
  for (const item of list) {
    if (cleaned.length >= MAX_ELEMENTS) break;
    const e = (item ?? {}) as Record<string, unknown>;
    const type = ELEMENT_TYPES.find((t) => t === e.type);
    if (!type) continue;

    const box = toBox(e.box);
    const x = box ? ((box[0] - floor[0]) / floorW) * 100 : e.x;
    const y = box ? ((box[1] - floor[1]) / floorH) * 100 : e.y;
    const w = round(clamp(box ? ((box[2] - box[0]) / floorW) * 100 : e.w, 1, 100, 10));
    const h = round(clamp(box ? ((box[3] - box[1]) / floorH) * 100 : e.h, 1, 100, 10));
    const [shelves, bins] = DEFAULT_SIZE[type] ?? [4, 3];
    const name = typeof e.name === "string" ? e.name.trim().slice(0, 40) : "";

    cleaned.push({
      type,
      w,
      h,
      x: round(clamp(x, 0, 100 - w, 0)),
      y: round(clamp(y, 0, 100 - h, 0)),
      shelves: Math.round(clamp(e.shelves, 1, 20, shelves)),
      bins: Math.round(clamp(e.bins, 1, 20, bins)),
      ...(name ? { name } : {}),
    });
  }

  const row = (e: { y: number }) => Math.round(e.y / 5);
  cleaned.sort((a, b) => row(a) - row(b) || a.x - b.x);

  const elements: LayoutElement[] = [];
  cleaned.forEach((e, i) => {
    elements.push({ ...e, id: `el-${i + 1}`, label: nextLabel(e.type, elements) });
  });

  const planAspect =
    isPlan && imageAspect
      ? drawingAspect(floorW / floorH, imageAspect, clamp(input.aspect, 0.4, 3, NaN))
      : input.aspect;
  return { aspect: round(clamp(planAspect, 0.4, 3, 1.5) * 10) / 10, elements };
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

/**
 * A plain map for warehouses set up by rack counts, with no drawing or photo: racks in rows,
 * in walking order. Returns null when there are no racks to place.
 */
export function layoutFromRacks(
  locations: Array<{ rack: string; shelf: string; bin: string }>
): WarehouseLayout | null {
  const racks = new Map<string, { shelves: Set<string>; bins: Set<string> }>();
  for (const loc of locations) {
    const rack = racks.get(loc.rack) ?? { shelves: new Set<string>(), bins: new Set<string>() };
    rack.shelves.add(loc.shelf);
    rack.bins.add(loc.bin);
    racks.set(loc.rack, rack);
  }
  if (!racks.size) return null;

  const names = [...racks.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const columns = Math.ceil(Math.sqrt(names.length * 2));
  const rows = Math.ceil(names.length / columns);
  const cell = { w: 90 / columns, h: 90 / rows };
  return {
    aspect: 1.5,
    elements: names.map((label, i) => ({
      id: `rack-${label}`,
      type: "rack",
      label,
      x: round(5 + (i % columns) * cell.w + cell.w * 0.2),
      y: round(5 + Math.floor(i / columns) * cell.h + cell.h * 0.15),
      w: round(Math.min(cell.w * 0.6, 5)),
      h: round(cell.h * 0.75),
      shelves: racks.get(label)!.shelves.size,
      bins: racks.get(label)!.bins.size,
    })),
  };
}
