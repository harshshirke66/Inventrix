import type { LayoutElement, WarehouseLayout } from "./warehouse-layout";

/** Width of the floor in 3D scene units; depth follows the layout's aspect. */
export const SCENE_WIDTH = 100;

export interface Footprint {
  /** Centre on the floor, with the floor itself centred on the origin. */
  x: number;
  z: number;
  width: number;
  depth: number;
}

export function floorDepth(layout: WarehouseLayout): number {
  return SCENE_WIDTH / layout.aspect;
}

export function footprint(layout: WarehouseLayout, e: LayoutElement): Footprint {
  const depth = floorDepth(layout);
  return {
    x: ((e.x + e.w / 2) / 100 - 0.5) * SCENE_WIDTH,
    z: ((e.y + e.h / 2) / 100 - 0.5) * depth,
    width: (e.w / 100) * SCENE_WIDTH,
    depth: (e.h / 100) * depth,
  };
}

/** Turns a dragged centre back into the element's top-left percentages, kept on the floor. */
export function positionFromCentre(
  layout: WarehouseLayout,
  e: LayoutElement,
  x: number,
  z: number
): { x: number; y: number } {
  const snap = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n * 2) / 2));
  return {
    x: snap((x / SCENE_WIDTH + 0.5) * 100 - e.w / 2, 100 - e.w),
    y: snap((z / floorDepth(layout) + 0.5) * 100 - e.h / 2, 100 - e.h),
  };
}

/** The floor edge closest to an element; docks and their trucks face that way. */
export function nearestWall(e: LayoutElement): "north" | "south" | "west" | "east" {
  const gaps = [
    ["north", e.y],
    ["south", 100 - e.y - e.h],
    ["west", e.x],
    ["east", 100 - e.x - e.w],
  ] as const;
  return gaps.reduce((best, gap) => (gap[1] < best[1] ? gap : best))[0];
}
