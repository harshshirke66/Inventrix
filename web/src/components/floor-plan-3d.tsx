"use client";

import { caption, ELEMENT_STYLES } from "@/components/floor-plan";
import { buildBlocks, paintOrder, project, type Block } from "@/lib/floor-3d";
import { isStorage, type WarehouseLayout } from "@/lib/warehouse-layout";

interface FloorPlan3DProps {
  layout: WarehouseLayout;
  turns?: number;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  occupancy?: Record<string, number>;
}

type Point = [number, number];

const points = (list: Point[]) => list.map((p) => p.join(",")).join(" ");
const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

export function FloorPlan3D({
  layout,
  turns = 0,
  selectedId,
  onSelect,
  occupancy,
}: FloorPlan3DProps) {
  const { width, depth, blocks } = buildBlocks(layout, turns);
  const flat = blocks
    .filter((b) => b.height === 0)
    .sort((a, b) => Number(a.element.type === "lane") - Number(b.element.type === "lane"));
  const solid = paintOrder(blocks.filter((b) => b.height > 0));

  const tallest = Math.max(20, ...solid.map((b) => b.height));
  const left = project(0, depth)[0] - 10;
  const right = project(width, 0)[0] + 10;
  const top = -tallest - 10;
  const bottom = project(width, depth)[1] + 10;

  const quad = (x1: number, y1: number, x2: number, y2: number, z: number) =>
    points([project(x1, y1, z), project(x2, y1, z), project(x2, y2, z), project(x1, y2, z)]);

  /** One visible side from floor point a to b, with shelf levels and bay dividers. */
  function side(block: Block, a: Point, b: Point, shade: number, key: string) {
    const { element, height } = block;
    const up = (p: Point): Point => [p[0], p[1] - height];
    const storage = isStorage(element.type);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const bays = storage ? Math.max(1, Math.min(12, Math.round(length / 35))) : 1;
    const levels = storage && element.type !== "pallet" ? Math.min(element.shelves, 8) : 1;
    const face = points([a, b, up(b), up(a)]);

    return (
      <g key={key}>
        <polygon points={face} fill={ELEMENT_STYLES[element.type].fill} />
        <polygon points={face} fill="#0f172a" opacity={shade} />
        <g stroke={ELEMENT_STYLES[element.type].stroke} strokeWidth={1}>
          {Array.from({ length: levels - 1 }, (_, i) => {
            const lift = (height * (i + 1)) / levels;
            return <line key={i} x1={a[0]} y1={a[1] - lift} x2={b[0]} y2={b[1] - lift} />;
          })}
          {Array.from({ length: bays - 1 }, (_, i) => {
            const foot = mix(a, b, (i + 1) / bays);
            return (
              <line key={`b${i}`} x1={foot[0]} y1={foot[1]} x2={foot[0]} y2={foot[1] - height} />
            );
          })}
        </g>
        <polygon points={face} fill="none" stroke={ELEMENT_STYLES[element.type].stroke} />
      </g>
    );
  }

  return (
    <svg
      viewBox={`${left} ${top} ${right - left} ${bottom - top}`}
      className="w-full rounded-md border bg-white"
      onClick={() => onSelect?.(null)}
      role="img"
      aria-label="Warehouse 3D view"
    >
      <polygon points={quad(0, 0, width, depth, 0)} fill="#f8fafc" stroke="#64748b" />
      {flat.map((b) => {
        const style = ELEMENT_STYLES[b.element.type];
        const [cx, cy] = project((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
        return (
          <g key={b.element.id} data-element={b.element.label}>
            <polygon
              points={quad(b.x1, b.y1, b.x2, b.y2, 0)}
              fill={style.fill}
              stroke={style.stroke}
              opacity={b.element.type === "lane" ? 0.8 : 0.7}
            />
            {b.element.type === "area" && (
              <text x={cx} y={cy} fontSize={13} fill="#475569" textAnchor="middle">
                {caption(b.element)}
              </text>
            )}
          </g>
        );
      })}
      {solid.map((block) => {
        const { element, x1, y1, x2, y2, height } = block;
        const style = ELEMENT_STYLES[element.type];
        const used = isStorage(element.type) ? occupancy?.[element.label] : undefined;
        const fill =
          used === undefined || used < 70 ? style.fill : used < 90 ? "#fde68a" : "#fecaca";
        const [cx, cy] = project((x1 + x2) / 2, (y1 + y2) / 2, height);
        const showLabel = element.type !== "conveyor";
        return (
          <g
            key={element.id}
            data-element={element.label}
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(element.id);
            }}
            style={{ cursor: onSelect ? "pointer" : "default" }}
          >
            <title>
              {`${element.name || element.label} (${style.label})` +
                (used === undefined ? "" : ` • ${used}% full`)}
            </title>
            {side(block, project(x1, y2), project(x2, y2), 0.12, "front")}
            {side(block, project(x2, y2), project(x2, y1), 0.25, "right")}
            <polygon
              points={quad(x1, y1, x2, y2, height)}
              fill={fill}
              stroke={style.stroke}
              strokeWidth={element.id === selectedId ? 4 : 1}
            />
            {showLabel && (
              <text
                x={cx}
                y={cy}
                fontSize={16}
                fill="#0f172a"
                textAnchor="middle"
                dominantBaseline="central"
                style={{ userSelect: "none" }}
              >
                {element.label}
                {used === undefined ? "" : ` ${used}%`}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
