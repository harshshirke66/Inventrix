"use client";

import { useState, type ComponentProps } from "react";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FloorPlan } from "@/components/floor-plan";
import { FloorPlan3D } from "@/components/floor-plan-3d";

/** The floor map with a 2D / 3D switch. Dragging works in 2D. */
export function FloorView(props: ComponentProps<typeof FloorPlan>) {
  const [view, setView] = useState<"2D" | "3D">("2D");
  const [turns, setTurns] = useState(0);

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
        {view === "3D" && (
          <Button type="button" size="sm" variant="outline" onClick={() => setTurns((t) => t + 1)}>
            <RotateCw className="h-3 w-3" />
            Rotate
          </Button>
        )}
      </div>
      {view === "2D" ? <FloorPlan {...props} /> : <FloorPlan3D {...props} turns={turns} />}
    </div>
  );
}
