"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, MapPin, Navigation, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface HeatmapLocker {
  locker_id: string;
  code: string;
  row: number;
  col: number;
  zone: string;
  checked: boolean;
  distance: number;
  probability: number;
  percentage: number;
  efficiency_score: number;
  explanation: string;
  signals: {
    neighbor: number;
    session: number;
    confusion: number;
    stale: number;
    time: number;
  };
}

export interface HeatmapData {
  expected_locker_id: string;
  missing_sku_id: string;
  confidence: number;
  fallback_recommended: boolean;
  fallback_message: string;
  top_suggestions: HeatmapLocker[];
  lockers: HeatmapLocker[];
}

interface MisplacedHeatmapProps {
  heatmap: HeatmapData;
  onMarkChecked: (lockerId: string) => void;
  onConfirmFound: (lockerId: string) => void;
  onResetChecks: () => void;
  busy?: boolean;
}

function cellColorClass(lk: HeatmapLocker, isExpected: boolean, isTop: boolean): string {
  if (isExpected) {
    return "border-2 border-slate-900 bg-slate-200 text-slate-900";
  }
  if (lk.checked) {
    return "border border-slate-200 bg-slate-100 text-slate-400 line-through";
  }
  const pct = lk.percentage;
  if (pct >= 8) {
    return isTop
      ? "border-2 border-red-700 bg-red-600 text-white shadow-sm"
      : "border border-red-500 bg-red-500 text-white";
  }
  if (pct >= 3) {
    return "border border-orange-400 bg-orange-400 text-white";
  }
  if (pct >= 1.2) {
    return "border border-amber-300 bg-amber-200 text-amber-950";
  }
  if (pct >= 0.5) {
    return "border border-lime-300 bg-lime-100 text-lime-900";
  }
  return "border border-emerald-200 bg-emerald-50 text-emerald-900";
}

export function MisplacedHeatmap({
  heatmap,
  onMarkChecked,
  onConfirmFound,
  onResetChecks,
  busy = false,
}: MisplacedHeatmapProps) {
  const [hovered, setHovered] = useState<HeatmapLocker | null>(null);
  const [selected, setSelected] = useState<HeatmapLocker | null>(null);

  const topIds = new Set(heatmap.top_suggestions.map((s) => s.locker_id));
  const activeLocker = hovered ?? selected ?? heatmap.top_suggestions[0] ?? null;

  // Sort lockers into row-major 10x10 order
  const gridLockers = [...heatmap.lockers].sort((a, b) =>
    a.row !== b.row ? a.row - b.row : a.col - b.col
  );

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Left 2 cols: 10x10 Digital Twin Grid */}
      <div className="lg:col-span-2 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-block h-3 w-3 rounded bg-emerald-100 border border-emerald-300" />
            Unlikely
            <span className="inline-block h-3 w-3 rounded bg-amber-200 border border-amber-300 ml-2" />
            Moderate
            <span className="inline-block h-3 w-3 rounded bg-red-600 ml-2" />
            High Probability
            <span className="inline-block h-3 w-3 rounded bg-slate-200 border-2 border-slate-900 ml-2" />
            Expected
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={heatmap.confidence >= 0.6 ? "default" : "secondary"}>
              Model Confidence: {Math.round(heatmap.confidence * 100)}%
            </Badge>
            <Button size="sm" variant="outline" onClick={onResetChecks} disabled={busy}>
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset Checks
            </Button>
          </div>
        </div>

        {heatmap.fallback_recommended && (
          <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{heatmap.fallback_message}</span>
          </div>
        )}

        <div className="grid grid-cols-10 gap-1.5 rounded-lg border bg-white p-3 shadow-sm">
          {gridLockers.map((lk) => {
            const isExpected = lk.locker_id === heatmap.expected_locker_id;
            const isTop = topIds.has(lk.locker_id);
            return (
              <button
                key={lk.locker_id}
                type="button"
                disabled={busy}
                onMouseEnter={() => setHovered(lk)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => setSelected(lk)}
                title={lk.explanation}
                className={`relative flex flex-col items-center justify-center rounded p-1.5 text-[11px] font-medium transition hover:scale-105 ${cellColorClass(
                  lk,
                  isExpected,
                  isTop
                )}`}
              >
                <span className="font-mono leading-none">{lk.code.replace("L-", "")}</span>
                <span className="mt-0.5 text-[10px] opacity-90">
                  {isExpected ? "EXP" : lk.checked ? "0%" : `${lk.percentage}%`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Plain-English Explainability Tooltip Card */}
        {activeLocker && (
          <div className="rounded-lg border bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" />
                <span className="font-semibold">{activeLocker.code}</span>
                <Badge variant="outline">Zone {activeLocker.zone}</Badge>
                <Badge>{activeLocker.percentage}% probability</Badge>
                <span className="text-xs text-muted-foreground">
                  {activeLocker.distance} steps away
                </span>
              </div>
              {activeLocker.locker_id !== heatmap.expected_locker_id && !activeLocker.checked && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onMarkChecked(activeLocker.locker_id)}
                  >
                    Mark Empty (Bayesian Update)
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => onConfirmFound(activeLocker.locker_id)}
                  >
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    Confirm Found Here
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-2 text-sm text-slate-700">{activeLocker.explanation}</p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
              <span>Neighbor: {activeLocker.signals.neighbor}</span>
              <span>Session: {activeLocker.signals.session}</span>
              <span>Confusion: {activeLocker.signals.confusion}</span>
              <span>Stale: {activeLocker.signals.stale}</span>
              <span>Time: {activeLocker.signals.time}</span>
            </div>
          </div>
        )}
      </div>

      {/* Right col: Ranked Search Path (prob / distance) */}
      <div className="space-y-3">
        <div className="rounded-lg border bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Navigation className="h-4 w-4 text-primary" />
            Cheapest Search Path (Top 5)
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Ranked by probability ÷ walking distance. Click &quot;Empty&quot; to re-normalize live.
          </p>

          <div className="mt-3 space-y-2.5">
            {heatmap.top_suggestions.map((s, idx) => (
              <div
                key={s.locker_id}
                className="rounded-md border p-2.5 text-xs hover:bg-slate-50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    #{idx + 1} {s.code} ({s.percentage}%)
                  </span>
                  <span className="text-muted-foreground">{s.distance} steps</span>
                </div>
                <p className="mt-1 text-muted-foreground line-clamp-2">{s.explanation}</p>
                <div className="mt-2 flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    disabled={busy}
                    onClick={() => onMarkChecked(s.locker_id)}
                  >
                    Empty
                  </Button>
                  <Button
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={busy}
                    onClick={() => onConfirmFound(s.locker_id)}
                  >
                    Found Here
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
