"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Warehouse as WarehouseIcon, Grid, Plus, Layers, X } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState } from "@/components/ui/page-header";
import { FloorPlanLegend } from "@/components/floor-plan";
import { FloorView } from "@/components/floor-view";
import type { WarehouseLayout } from "@/lib/warehouse-layout";

interface WarehouseSummary {
  id: string;
  code: string;
  name: string;
  address: string | null;
  zoneCount: number;
  locationCount: number;
  totalCapacity: number;
  totalOccupied: number;
  utilizationPct: number;
  zones: Array<{ id: string; code: string; name: string; handlingType: string }>;
}

interface LocationDetail {
  id: string;
  code: string;
  rack: string;
  shelf: string;
  bin: string;
  capacity: number;
  occupied: number;
  occupancyPct: number;
  zone: { id: string; code: string; name: string; handlingType: string } | null;
}

export default function WarehousesPage() {
  const queryClient = useQueryClient();
  const [showAddWarehouse, setShowAddWarehouse] = useState(false);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [whCode, setWhCode] = useState("");
  const [whName, setWhName] = useState("");
  const [whAddress, setWhAddress] = useState("");

  const [zoneCode, setZoneCode] = useState("");
  const [zoneName, setZoneName] = useState("");
  const [handlingType, setHandlingType] = useState<"STANDARD" | "COLD" | "HAZMAT" | "HIGH_VALUE">("STANDARD");

  const [zoneId, setZoneId] = useState("");
  const [rack, setRack] = useState("R1");
  const [shelf, setShelf] = useState("S1");
  const [bin, setBin] = useState("B1");
  const [capacity, setCapacity] = useState("100");
  const [error, setError] = useState<string | null>(null);

  const { data: warehousesData } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => apiFetch<{ warehouses: WarehouseSummary[] }>("/api/warehouses"),
  });

  const activeWarehouseId = selectedWarehouseId || warehousesData?.warehouses[0]?.id || "";
  const activeWarehouse = warehousesData?.warehouses.find((w) => w.id === activeWarehouseId);

  const { data: detailData } = useQuery({
    queryKey: ["warehouse-locations", activeWarehouseId],
    enabled: Boolean(activeWarehouseId),
    queryFn: () =>
      apiFetch<{ warehouse: { layout: WarehouseLayout | null }; locations: LocationDetail[] }>(
        `/api/warehouses/${activeWarehouseId}/locations`
      ),
  });

  const layout = detailData?.warehouse.layout;
  const rackTotals: Record<string, { occupied: number; capacity: number }> = {};
  for (const loc of detailData?.locations ?? []) {
    const total = (rackTotals[loc.rack] ??= { occupied: 0, capacity: 0 });
    total.occupied += loc.occupied;
    total.capacity += loc.capacity;
  }
  const rackOccupancy = Object.fromEntries(
    Object.entries(rackTotals).map(([rack, t]) => [
      rack,
      t.capacity > 0 ? Math.min(100, Math.round((t.occupied / t.capacity) * 100)) : 0,
    ])
  );

  const createWarehouse = useMutation({
    mutationFn: () =>
      apiFetch("/api/warehouses", {
        method: "POST",
        body: JSON.stringify({ code: whCode, name: whName, address: whAddress }),
      }),
    onSuccess: () => {
      setWhCode("");
      setWhName("");
      setWhAddress("");
      setError(null);
      setShowAddWarehouse(false);
      void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Failed"),
  });

  const createZone = useMutation({
    mutationFn: () =>
      apiFetch(`/api/warehouses/${activeWarehouseId}/locations`, {
        method: "POST",
        body: JSON.stringify({
          kind: "zone",
          code: zoneCode,
          name: zoneName,
          handlingType,
        }),
      }),
    onSuccess: () => {
      setZoneCode("");
      setZoneName("");
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Failed"),
  });

  const createLocation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/warehouses/${activeWarehouseId}/locations`, {
        method: "POST",
        body: JSON.stringify({
          kind: "location",
          zoneId: zoneId || undefined,
          rack,
          shelf,
          bin,
          capacity: Number(capacity),
        }),
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["warehouse-locations", activeWarehouseId] });
      void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Failed"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warehouses & Storage Topology"
        description="Configure facilities, handling zones, rack/shelf/bin hierarchy, and monitor occupancy."
        actions={
          <Button size="sm" onClick={() => setShowAddWarehouse((v) => !v)}>
            {showAddWarehouse ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAddWarehouse ? "Close Form" : "New Warehouse"}
          </Button>
        }
      />

      {showAddWarehouse && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <WarehouseIcon className="h-4 w-4 text-primary" />
              Register Warehouse
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-3 sm:grid-cols-4"
              onSubmit={(e) => {
                e.preventDefault();
                createWarehouse.mutate();
              }}
            >
              <Input
                placeholder="Code (e.g. WH-01)"
                value={whCode}
                onChange={(e) => setWhCode(e.target.value)}
                required
              />
              <Input
                placeholder="Warehouse name"
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                required
              />
              <Input
                placeholder="Address (optional)"
                value={whAddress}
                onChange={(e) => setWhAddress(e.target.value)}
              />
              <Button type="submit" disabled={createWarehouse.isPending}>
                Create Warehouse
              </Button>
            </form>
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          </CardContent>
        </Card>
      )}

      {!warehousesData?.warehouses.length ? (
        <EmptyState
          icon={WarehouseIcon}
          title="No warehouses configured"
          description="Click New Warehouse above to set up your first storage facility."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {warehousesData.warehouses.map((wh) => (
            <Card
              key={wh.id}
              className={`cursor-pointer transition-colors ${
                activeWarehouseId === wh.id
                  ? "border-primary ring-1 ring-primary"
                  : "hover:border-slate-300"
              }`}
              onClick={() => setSelectedWarehouseId(wh.id)}
            >
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle>{wh.name}</CardTitle>
                  <Badge variant="outline">{wh.code}</Badge>
                </div>
                <CardDescription>{wh.address ?? "No address specified"}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between tabular-nums">
                  <span>
                    {wh.zoneCount} zones • {wh.locationCount} bins
                  </span>
                  <span>
                    {wh.totalOccupied} / {wh.totalCapacity} ({wh.utilizationPct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${wh.utilizationPct}%` }}
                  />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {layout && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Grid className="h-4 w-4 text-primary" />
              Floor Map ({activeWarehouse?.code})
            </CardTitle>
            <CardDescription>Rack positions with current fill level</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <FloorView layout={layout} occupancy={rackOccupancy} />
            <FloorPlanLegend layout={layout} />
          </CardContent>
        </Card>
      )}

      {activeWarehouseId && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" />
                Zones ({activeWarehouse?.code})
              </CardTitle>
              <CardDescription>Group bins by handling requirements</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  createZone.mutate();
                }}
              >
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="Zone code (e.g. Z-A)"
                    value={zoneCode}
                    onChange={(e) => setZoneCode(e.target.value)}
                    required
                  />
                  <select
                    className="h-9 rounded-md border border-input bg-card px-2 text-xs"
                    value={handlingType}
                    onChange={(e) => setHandlingType(e.target.value as typeof handlingType)}
                  >
                    <option value="STANDARD">Standard</option>
                    <option value="COLD">Cold Storage</option>
                    <option value="HAZMAT">Hazmat</option>
                    <option value="HIGH_VALUE">High Value</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="Zone name"
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    required
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    Add
                  </Button>
                </div>
              </form>
              <div className="space-y-1.5">
                {activeWarehouse?.zones.map((z) => (
                  <div
                    key={z.id}
                    className="flex items-center justify-between rounded border px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-medium">
                      <span className="font-mono text-slate-500">{z.code}</span> — {z.name}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {z.handlingType}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Grid className="h-4 w-4 text-primary" />
                  Storage Bin Map
                </CardTitle>
                <CardDescription>Visual occupancy across configured storage bins</CardDescription>
              </div>
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  createLocation.mutate();
                }}
              >
                <select
                  className="h-8 rounded-md border border-input bg-card px-2 text-xs"
                  value={zoneId}
                  onChange={(e) => setZoneId(e.target.value)}
                >
                  <option value="">No Zone</option>
                  {activeWarehouse?.zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.code}
                    </option>
                  ))}
                </select>
                <Input
                  className="h-8 w-16 text-xs"
                  placeholder="Rack"
                  value={rack}
                  onChange={(e) => setRack(e.target.value)}
                  required
                />
                <Input
                  className="h-8 w-16 text-xs"
                  placeholder="Shelf"
                  value={shelf}
                  onChange={(e) => setShelf(e.target.value)}
                  required
                />
                <Input
                  className="h-8 w-16 text-xs"
                  placeholder="Bin"
                  value={bin}
                  onChange={(e) => setBin(e.target.value)}
                  required
                />
                <Input
                  type="number"
                  min={1}
                  className="h-8 w-20 text-xs"
                  placeholder="Cap"
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  required
                />
                <Button type="submit" size="sm" disabled={createLocation.isPending}>
                  <Plus className="h-3.5 w-3.5" />
                  Add Bin
                </Button>
              </form>
            </CardHeader>
            <CardContent>
              {!detailData?.locations.length ? (
                <EmptyState
                  icon={Grid}
                  title="No storage bins yet"
                  description="Add rack, shelf, and bin coordinates above to start mapping inventory."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {detailData.locations.map((loc) => {
                    const barColor =
                      loc.occupancyPct >= 90
                        ? "bg-red-500"
                        : loc.occupancyPct >= 70
                          ? "bg-amber-500"
                          : "bg-emerald-500";
                    return (
                      <div key={loc.id} className="rounded-md border bg-slate-50/70 p-3">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {loc.code}
                          </span>
                          <span className="text-[10px] tabular-nums text-slate-500">
                            {loc.occupancyPct}%
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] tabular-nums text-slate-500">
                          {loc.occupied} / {loc.capacity} units
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full ${barColor}`}
                            style={{ width: `${loc.occupancyPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
