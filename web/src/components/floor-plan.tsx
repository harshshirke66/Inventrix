"use client";

import { useRef, useState } from "react";
import type { ShelfSlot } from "@/lib/shelf-slots";
import {
  isStorage,
  type ElementType,
  type LayoutElement,
  type WarehouseLayout,
} from "@/lib/warehouse-layout";

export const ELEMENT_STYLES: Record<ElementType, { label: string; fill: string; stroke: string }> = {
  rack: { label: "Rack", fill: "#dbeafe", stroke: "#2563eb" },
  cold: { label: "Fridge / Cold", fill: "#cffafe", stroke: "#0891b2" },
  hazmat: { label: "Hazmat", fill: "#fef3c7", stroke: "#d97706" },
  high_value: { label: "High-Value", fill: "#ede9fe", stroke: "#7c3aed" },
  pallet: { label: "Pallet Area", fill: "#ffedd5", stroke: "#ea580c" },
  conveyor: { label: "Conveyor", fill: "#94a3b8", stroke: "#334155" },
  lane: { label: "Traffic Lane", fill: "#60a5fa", stroke: "#3b82f6" },
  area: { label: "Marked Area", fill: "#fef9c3", stroke: "#eab308" },
  dock: { label: "Loading Dock", fill: "#e2e8f0", stroke: "#475569" },
  office: { label: "Office", fill: "#f1f5f9", stroke: "#94a3b8" },
  entrance: { label: "Entrance", fill: "#dcfce7", stroke: "#16a34a" },
  forklift: { label: "Forklift", fill: "#fde047", stroke: "#a16207" },
  worker: { label: "Worker", fill: "#bef264", stroke: "#4d7c0f" },
  extinguisher: { label: "Fire Extinguisher", fill: "#fca5a5", stroke: "#dc2626" },
};

const WIDTH = 1000;

/** Floor markings go underneath so they never hide racks. */
const LAYER: Partial<Record<ElementType, number>> = { area: 0, lane: 1 };

const UNLABELLED = new Set<ElementType>(["lane", "conveyor", "worker", "extinguisher"]);

function drawOrder(elements: LayoutElement[]) {
  return [...elements].sort((a, b) => (LAYER[a.type] ?? 2) - (LAYER[b.type] ?? 2));
}

export function caption(el: LayoutElement) {
  return el.type === "area" ? (el.name ?? el.label) : el.label;
}

interface FloorPlanProps {
  layout: WarehouseLayout;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  /** Pass to allow dragging elements. */
  onMove?: (id: string, x: number, y: number) => void;
  /** Occupancy percentage per rack label, shown on storage elements. */
  occupancy?: Record<string, number>;
  /** Labels of the racks to point out, such as those holding a searched product. */
  highlight?: string[];
  /** Boxes per shelf position, by rack label. */
  slots?: Record<string, ShelfSlot[]>;
  /** Label of a rack the 3D view should open zoomed in on. */
  zoomTo?: string;
  /** Code of a single bin for the 3D view to mark. */
  target?: string;
}

export function FloorPlan({
  layout,
  selectedId,
  onSelect,
  onMove,
  occupancy,
  highlight,
  slots,
}: FloorPlanProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const height = WIDTH / layout.aspect;

  function toPercent(e: React.PointerEvent) {
    const box = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    };
  }

  function startDrag(e: React.PointerEvent, el: LayoutElement) {
    e.stopPropagation();
    onSelect?.(el.id);
    if (!onMove) return;
    const p = toPercent(e);
    svgRef.current!.setPointerCapture(e.pointerId);
    setDrag({ id: el.id, dx: p.x - el.x, dy: p.y - el.y });
  }

  function moveDrag(e: React.PointerEvent) {
    const el = drag && layout.elements.find((item) => item.id === drag.id);
    if (!drag || !el) return;
    const p = toPercent(e);
    const snap = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n)));
    onMove?.(el.id, snap(p.x - drag.dx, 100 - el.w), snap(p.y - drag.dy, 100 - el.h));
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${WIDTH} ${height}`}
      className="w-full rounded-md border bg-white"
      style={{ touchAction: onMove ? "none" : undefined }}
      onPointerDown={() => onSelect?.(null)}
      onPointerMove={moveDrag}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
      role="img"
      aria-label="Warehouse floor map"
    >
      {drawOrder(layout.elements).map((el) => {
        const style = ELEMENT_STYLES[el.type];
        const x = (el.x / 100) * WIDTH;
        const y = (el.y / 100) * height;
        const w = (el.w / 100) * WIDTH;
        const h = (el.h / 100) * height;
        const used = isStorage(el.type) ? occupancy?.[el.label] : undefined;
        const fill =
          used === undefined || used < 70 ? style.fill : used < 90 ? "#fde68a" : "#fecaca";
        const checked = slots?.[el.label]?.reduce((sum, s) => sum + s.checked, 0) ?? 0;
        const vertical = h > w * 1.4;
        const isArea = el.type === "area";
        const size = Math.max(10, Math.min(isArea ? 15 : 26, (vertical ? w : h) * 0.45));
        // Zone names sit on the lower edge so items inside the zone do not cover them.
        const textY = isArea && !vertical ? y + h - size * 0.8 : y + h / 2;
        return (
          <g
            key={el.id}
            data-element={el.label}
            onPointerDown={(e) => startDrag(e, el)}
            style={{ cursor: onMove ? "move" : onSelect ? "pointer" : "default" }}
          >
            <title>
              {`${el.name || el.label} (${style.label})` +
                (isStorage(el.type) ? ` • ${el.shelves} shelves × ${el.bins} bins` : "") +
                (used === undefined ? "" : ` • ${used}% full`)}
            </title>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={6}
              fill={fill}
              stroke={style.stroke}
              strokeWidth={el.id === selectedId ? 6 : 2}
            />
            {highlight?.includes(el.label) && (
              <rect
                x={x - 5}
                y={y - 5}
                width={w + 10}
                height={h + 10}
                rx={9}
                fill="none"
                stroke="#e11d48"
                strokeWidth={7}
                className="animate-pulse"
              />
            )}
            <text
              x={x + w / 2}
              y={textY}
              fontSize={size}
              fill="#0f172a"
              textAnchor="middle"
              dominantBaseline="central"
              transform={vertical ? `rotate(-90 ${x + w / 2} ${y + h / 2})` : undefined}
              style={{ userSelect: "none" }}
            >
              {UNLABELLED.has(el.type) ? "" : caption(el)}
              {used === undefined ? "" : ` ${used}%`}
              {checked ? ` ✓${checked}` : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function FloorPlanLegend({ layout }: { layout: WarehouseLayout }) {
  const present = [...new Set(layout.elements.map((e) => e.type))];
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
      {present.map((type) => (
        <span key={type} className="flex items-center gap-1">
          <span
            className="h-2.5 w-2.5 rounded-sm border"
            style={{
              background: ELEMENT_STYLES[type].fill,
              borderColor: ELEMENT_STYLES[type].stroke,
            }}
          />
          {ELEMENT_STYLES[type].label}
        </span>
      ))}
    </div>
  );
}
