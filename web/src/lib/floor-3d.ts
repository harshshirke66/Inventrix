import type { ElementType, LayoutElement, WarehouseLayout } from "./warehouse-layout";

export const SCENE_WIDTH = 1000;
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

/** Box on the floor, in scene units, after rotation. */
export interface Block {
  element: LayoutElement;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  height: number;
}

const HEIGHTS: Record<ElementType, number> = {
  rack: 18,
  cold: 70,
  hazmat: 18,
  high_value: 18,
  pallet: 28,
  conveyor: 20,
  lane: 0,
  area: 0,
  dock: 8,
  office: 45,
  entrance: 50,
};

/** Racks grow with their shelf count; everything else has a fixed height. */
export function blockHeight(e: LayoutElement): number {
  const perShelf = e.type === "rack" || e.type === "hazmat" || e.type === "high_value";
  return perShelf ? HEIGHTS[e.type] * Math.min(e.shelves, 8) : HEIGHTS[e.type];
}

export function project(x: number, y: number, z = 0): [number, number] {
  return [(x - y) * COS, (x + y) * SIN - z];
}

/** Lays the plan out in scene units, turned by `turns` quarter turns. */
export function buildBlocks(layout: WarehouseLayout, turns: number) {
  let width = SCENE_WIDTH;
  let depth = SCENE_WIDTH / layout.aspect;
  let blocks: Block[] = layout.elements.map((element) => ({
    element,
    x1: (element.x / 100) * width,
    y1: (element.y / 100) * depth,
    x2: ((element.x + element.w) / 100) * width,
    y2: ((element.y + element.h) / 100) * depth,
    height: blockHeight(element),
  }));

  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) {
    const d = depth;
    blocks = blocks.map((b) => ({ ...b, x1: d - b.y2, y1: b.x1, x2: d - b.y1, y2: b.x2 }));
    [width, depth] = [depth, width];
  }

  return { width, depth, blocks };
}

/**
 * Back-to-front order for the isometric view: a block is drawn before every block that
 * lies entirely to its right or in front of it.
 */
export function paintOrder(blocks: Block[]): Block[] {
  const EPS = 0.5;
  const behind = (a: Block, b: Block) => a.x2 <= b.x1 + EPS || a.y2 <= b.y1 + EPS;
  const centre = (b: Block) => b.x1 + b.x2 + b.y1 + b.y2;
  const pending = [...blocks].sort((a, b) => centre(a) - centre(b));
  const ordered: Block[] = [];

  while (pending.length) {
    // Overlapping blocks can form a cycle; fall back to the one furthest back.
    const free = pending.findIndex((b) =>
      pending.every((a) => a === b || !behind(a, b) || behind(b, a))
    );
    ordered.push(...pending.splice(Math.max(0, free), 1));
  }
  return ordered;
}
