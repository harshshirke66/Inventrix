"use client";

import { Layers, Snowflake } from "lucide-react";
import { Input } from "@/components/ui/input";
import { LayoutBuilder } from "@/components/layout-builder";
import { FloorView } from "@/components/floor-view";
import { manualBinCount, type StorageSetupState } from "@/lib/storage-setup";
import { countLayoutBins, isStorage } from "@/lib/warehouse-layout";

interface StorageSetupProps {
  value: StorageSetupState;
  onChange: (value: StorageSetupState) => void;
}

const MODES = [
  { id: "MANUAL", label: "Enter counts", desc: "Type racks and shelves" },
  { id: "MAP", label: "Photo / Blueprint", desc: "Auto-generate a 2D / 3D map" },
] as const;

/** Storage layout step: type rack counts, or build a floor map from a photo or blueprint. */
export function StorageSetup({ value, onChange }: StorageSetupProps) {
  const set = (patch: Partial<StorageSetupState>) => onChange({ ...value, ...patch });

  function numberInput(
    label: string,
    key:
      | "rackCount"
      | "shelvesPerRack"
      | "binsPerShelf"
      | "defaultBinCapacity"
      | "fridgeCount"
      | "fridgeCapacity",
    max?: number
  ) {
    return (
      <label className="block space-y-1.5 text-xs font-medium text-slate-700">
        {label}
        <Input
          type="number"
          min={1}
          max={max}
          value={value[key]}
          onChange={(e) => set({ [key]: e.target.value })}
          required
        />
      </label>
    );
  }

  function zoneToggle(label: string, key: "hasHazmatZone" | "hasHighValueZone") {
    return (
      <label className="flex cursor-pointer items-center justify-between rounded-md border p-2.5 text-xs">
        <span>{label}</span>
        <input
          type="checkbox"
          checked={value[key]}
          onChange={(e) => set({ [key]: e.target.checked })}
          className="h-4 w-4"
        />
      </label>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {MODES.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => set({ mode: option.id })}
            aria-pressed={value.mode === option.id}
            className={`rounded-md border p-2.5 text-left transition-colors ${
              value.mode === option.id
                ? "border-primary bg-primary/5"
                : "border-slate-200 hover:bg-slate-50"
            }`}
          >
            <div className="text-xs font-semibold text-slate-900">{option.label}</div>
            <div className="text-[11px] text-slate-500">{option.desc}</div>
          </button>
        ))}
      </div>

      {value.mode === "MAP" ? (
        <>
          <LayoutBuilder layout={value.layout} onChange={(layout) => set({ layout })} />
          <div className="grid grid-cols-2 gap-3">
            {numberInput("Capacity per rack bin (units)", "defaultBinCapacity")}
            {numberInput("Capacity per fridge bin", "fridgeCapacity")}
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {numberInput("Number of Racks", "rackCount", 50)}
            {numberInput("Shelves per Rack", "shelvesPerRack", 20)}
            {numberInput("Bins per Shelf", "binsPerShelf", 20)}
            {numberInput("Default Bin Capacity (units)", "defaultBinCapacity")}
          </div>

          <div className="space-y-2.5 rounded-md border bg-slate-50/70 p-3">
            <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-slate-800">
              <span className="flex items-center gap-2">
                <Snowflake className="h-4 w-4 text-primary" />
                Do you have Cold Storage / Fridges?
              </span>
              <input
                type="checkbox"
                checked={value.hasColdStorage}
                onChange={(e) => set({ hasColdStorage: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
            </label>
            {value.hasColdStorage && (
              <div className="grid grid-cols-2 gap-3 pt-2">
                {numberInput("Number of Fridges", "fridgeCount", 50)}
                {numberInput("Capacity per Fridge", "fridgeCapacity")}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {zoneToggle("Hazmat Zone", "hasHazmatZone")}
            {zoneToggle("High-Value Zone", "hasHighValueZone")}
          </div>
        </>
      )}
    </div>
  );
}

/** Read-only recap of the chosen storage, shown before provisioning. */
export function StorageSummary({ value }: { value: StorageSetupState }) {
  if (value.mode === "MAP") {
    return (
      <>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">From floor map</span>
          <span className="font-semibold tabular-nums text-slate-900">
            {value.layout.elements.filter((e) => isStorage(e.type)).length} storage units,{" "}
            {countLayoutBins(value.layout)} bins
          </span>
        </div>
        <FloorView layout={value.layout} />
      </>
    );
  }

  const zones = [value.hasHazmatZone && "Hazmat", value.hasHighValueZone && "High-Value"];
  return (
    <>
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-slate-500">
          <Layers className="h-3.5 w-3.5" />
          Standard Storage Bins
        </span>
        <span className="font-semibold tabular-nums text-slate-900">
          {manualBinCount(value)} bins ({value.rackCount} racks × {value.shelvesPerRack} shelves ×{" "}
          {value.binsPerShelf} bins)
        </span>
      </div>
      {value.hasColdStorage && (
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-slate-500">
            <Snowflake className="h-3.5 w-3.5" />
            Cold Storage / Fridges
          </span>
          <span className="font-semibold tabular-nums text-slate-900">
            {value.fridgeCount} units ({value.fridgeCapacity} cap each)
          </span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className="text-slate-500">Additional Zones</span>
        <span className="font-medium text-slate-800">
          {zones.filter(Boolean).join(", ") || "None"}
        </span>
      </div>
    </>
  );
}
