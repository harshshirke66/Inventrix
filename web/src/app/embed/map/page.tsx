"use client";

import { useEffect, useMemo, useState } from "react";
import { FloorPlanLegend } from "@/components/floor-plan";
import { FloorView } from "@/components/floor-view";
import { ShelfView } from "@/components/shelf-view";
import { slotsByRack } from "@/lib/shelf-slots";
import { layoutFromRacks, type WarehouseLayout } from "@/lib/warehouse-layout";

/** What the phone app hands over: its own signed-in reply from the locations API. */
interface MapData {
  warehouse: { code: string; name: string; layout: WarehouseLayout | null };
  locations: Array<Parameters<typeof slotsByRack>[0][number]>;
  /** The bin to point out. */
  target: string;
}

declare global {
  interface Window {
    showMap?: (data: MapData) => void;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

/**
 * The floor map on its own, shown inside the phone app. It fetches nothing and holds no
 * data until the app passes it in, so it needs no sign-in of its own.
 */
export default function EmbeddedMap() {
  const [data, setData] = useState<MapData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    window.showMap = setData;
    window.ReactNativeWebView?.postMessage("ready");
    return () => {
      delete window.showMap;
    };
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const layout = data.warehouse.layout ?? layoutFromRacks(data.locations);
    const slots = slotsByRack(data.locations);
    const bin = data.locations.find((l) => l.code === data.target);
    const occupancy: Record<string, number> = {};
    for (const rack of new Set(data.locations.map((l) => l.rack))) {
      const bins = data.locations.filter((l) => l.rack === rack);
      const capacity = bins.reduce((sum, l) => sum + (l as { capacity?: number }).capacity!, 0);
      const occupied = bins.reduce((sum, l) => sum + l.occupied, 0);
      occupancy[rack] = capacity ? Math.min(100, Math.round((occupied / capacity) * 100)) : 0;
    }
    return { layout, slots, bin, occupancy, highlight: bin ? [bin.rack] : [] };
  }, [data]);

  if (!view?.layout) {
    return (
      <p className="p-6 text-center text-sm text-slate-500">
        {data ? "This warehouse has no map yet." : "Loading map..."}
      </p>
    );
  }

  return (
    <main className="space-y-2 bg-white p-2">
      {view.bin && (
        <p className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white">
          Rack <b>{view.bin.rack}</b> · Shelf <b>{view.bin.shelf}</b> · Bin <b>{view.bin.bin}</b>
        </p>
      )}
      <FloorView
        defaultView="3D"
        layout={view.layout}
        occupancy={view.occupancy}
        slots={view.slots}
        highlight={view.highlight}
        zoomTo={view.bin?.rack}
        target={view.bin?.code}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
      <FloorPlanLegend layout={view.layout} />
      {view.bin && view.slots[view.bin.rack] && (
        <ShelfView rack={view.bin.rack} slots={view.slots[view.bin.rack]!} mark={view.bin.code} />
      )}
    </main>
  );
}
