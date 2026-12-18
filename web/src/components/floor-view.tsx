"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { FloorPlan } from "@/components/floor-plan";

/** Loaded on demand: it needs WebGL and is by far the largest part of this page. */
const FloorPlan3D = dynamic(() => import("@/components/floor-plan-3d"), {
  ssr: false,
  loading: () => <div className="h-[320px] animate-pulse rounded-lg border bg-slate-100" />,
});

/** The floor map with a 2D / 3D switch. */
export function FloorView({
  defaultView = "2D",
  ...props
}: ComponentProps<typeof FloorPlan> & { defaultView?: "2D" | "3D" }) {
  const [view, setView] = useState(defaultView);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-end gap-1.5">
        {(["2D", "3D"] as const).map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={view === option ? "primary" : "outline"}
            aria-pressed={view === option}
            onClick={() => setView(option)}
          >
            {option}
          </Button>
        ))}
      </div>
      {view === "2D" ? <FloorPlan {...props} /> : <FloorPlan3D {...props} />}
    </div>
  );
}
