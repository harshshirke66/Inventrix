"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Warehouse as WarehouseIcon, Grid, Plus, Layers, X } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState, Loading } from "@/components/ui/page-header";
import { FloorPlanLegend } from "@/components/floor-plan";
import { FloorView } from "@/components/floor-view";
import { WarehouseForm } from "@/components/warehouse-form";
import { ShelfView } from "@/components/shelf-view";
import { slotsByRack } from "@/lib/shelf-slots";
import { layoutFromRacks, type WarehouseLayout } from "@/lib/warehouse-layout";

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
  inventory: Array<{ quantity: number; product: { id: string; sku: string; name: string } }>;
  boxes: Array<{ quantity: number; scannedAt: string | null; productId: string }>;
}

export default function WarehousesPage() {
  const queryClient = useQueryClient();
  const [showAddWarehouse, setShowAddWarehouse] = useState(false);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [zoneCode, setZoneCode] = useState("");
  const [zoneName, setZoneName] = useState("");
  const [handlingType, setHandlingType] = useState<"STANDARD" | "COLD" | "HAZMAT" | "HIGH_VALUE">("STANDARD");

  const [zoneId, setZoneId] = useState("");
  const [rack, setRack] = useState("R1");
  const [shelf, setShelf] = useState("S1");
  const [bin, setBin] = useState("B1");
  const [capacity, setCapacity] = useState("100");
  const [error, setError] = useState<string | null>(null);
  const [find, setFind] = useState("");

  const { data: warehousesData, isLoading: loadingWarehouses } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => apiFetch<{ warehouses: WarehouseSummary[] }>("/api/warehouses"),
  });

  const activeWarehouseId = selectedWarehouseId || warehousesData?.warehouses[0]?.id || "";
  const activeWarehouse = warehousesData?.warehouses.find((w) => w.id === activeWarehouseId);

  const { data: detailData, isLoading: loadingDetail } = useQuery({
    // Workers check boxes in from phones while this is open.
    refetchInterval: 15_000,
    queryKey: ["warehouse-locations", activeWarehouseId],
    enabled: Boolean(activeWarehouseId),
    queryFn: () =>
      apiFetch<{ warehouse: { layout: WarehouseLayout | null }; locations: LocationDetail[] }>(
        `/api/warehouses/${activeWarehouseId}/locations`
      ),
  });

  // Memoised so the 3D view is not rebuilt on every keystroke of the search box.
  const layout = useMemo(
    () => detailData && (detailData.warehouse.layout ?? layoutFromRacks(detailData.locations)),
    [detailData]
  );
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

  const slots = slotsByRack(detailData?.locations ?? []);
  const [markedBin, setMarkedBin] = useState<string>();

  // Arriving from the product list: open that warehouse and search for the product.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setSelectedWarehouseId(params.get("warehouse") ?? "");
    setFind(params.get("find") ?? "");
  }, []);

  const [elementId, setElementId] = useState<string | null>(null);
  const rackLabel = layout?.elements.find((e) => e.id === elementId)?.label;
  const query = find.trim().toLowerCase();
  // With a search, the bins holding matches; otherwise whatever the clicked rack holds.
  const stored = (detailData?.locations ?? []).flatMap((loc) =>
    loc.inventory
      .filter(
        (i) =>
          i.quantity > 0 &&
          (query
            ? i.product.name.toLowerCase().includes(query) || i.product.sku.toLowerCase().includes(query)
            : loc.rack === rackLabel)
      )
      .map((i) => ({ rack: loc.rack, code: loc.code, quantity: i.quantity, product: i.product }))
  );
  const highlight = query ? [...new Set(stored.map((s) => s.rack))] : [];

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
        <WarehouseForm
          onCreated={(warehouseId) => {
            setShowAddWarehouse(false);
            setSelectedWarehouseId(warehouseId);
            void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
          }}
        />
      )}

      {loadingWarehouses ? (
<Loading />
) : !warehousesData?.warehouses.length ? (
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
            <CardDescription>Find a product, or click a rack to see what it holds</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Input
              type="search"
              placeholder="Find a product on the map (name or SKU)..."
              value={find}
              onChange={(e) => setFind(e.target.value)}
              aria-label="Find a product on the map"
            />
            <FloorView
              layout={layout}
              occupancy={rackOccupancy}
              slots={slots}
              target={markedBin}
              zoomTo={detailData?.locations.find((l) => l.code === markedBin)?.rack}
              highlight={highlight}
              selectedId={elementId}
              onSelect={setElementId}
            />
            <FloorPlanLegend layout={layout} />
            {rackLabel && slots[rackLabel] && (
              <ShelfView
                rack={rackLabel}
                slots={slots[rackLabel]}
                mark={markedBin}
                onPick={setMarkedBin}
              />
            )}
            {(query || rackLabel) && (
              <div className="rounded-md border p-3 text-xs">
                <p className="mb-1 font-semibold text-slate-900">
                  {query ? `Results for "${find.trim()}"` : `In ${rackLabel}`}
                </p>
                {!stored.length ? (
                  <p className="text-slate-500">
                    {query ? "Not stocked in this warehouse." : "Nothing is stored here."}
                  </p>
                ) : (
                  <ul className="max-h-48 divide-y overflow-y-auto">
                    {stored.map((s) => (
                      <li key={s.code + s.product.id} className="flex justify-between gap-3 py-1">
                        <span>
                          <span className="font-mono text-slate-500">{s.product.sku}</span>{" "}
                          {s.product.name}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {s.code} • {s.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}

      {activeWarehouseId && (
        <div className="grid items-start gap-6 lg:grid-cols-3">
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
                    className="h-10 rounded-md border border-input bg-card px-2 text-xs"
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
                <CardDescription>One row per rack. Point at a bin to see what is in it.</CardDescription>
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
              {loadingDetail ? (
<Loading />
) : !detailData?.locations.length ? (
                <EmptyState
                  icon={Grid}
                  title="No storage bins yet"
                  description="Add rack, shelf, and bin coordinates above to start mapping inventory."
                />
              ) : (
                <div className="max-h-[32rem] divide-y overflow-y-auto pr-1">
                  {Object.entries(rackTotals).map(([rackName, total]) => (
                    <div key={rackName} className="flex gap-3 py-2.5">
                      <div className="w-16 shrink-0">
                        <p className="font-mono text-sm font-bold text-slate-900">{rackName}</p>
                        <p className="text-[11px] tabular-nums text-slate-500">
                          {rackOccupancy[rackName]}% · {total.occupied}
                        </p>
                      </div>
                      <div className="flex flex-1 flex-wrap gap-1.5">
                        {detailData.locations
                          .filter((loc) => loc.rack === rackName)
                          .map((loc) => {
                            const checked = loc.boxes.filter((b) => b.scannedAt).length;
                            return (
                              <div
                                key={loc.id}
                                title={[
                                  loc.code,
                                  `${loc.occupied} / ${loc.capacity} units (${loc.occupancyPct}%)`,
                                  loc.boxes.length ? `${checked} of ${loc.boxes.length} boxes checked in` : "",
                                  ...loc.inventory
                                    .filter((i) => i.quantity > 0)
                                    .map((i) => `${i.product.name}: ${i.quantity}`),
                                ]
                                  .filter(Boolean)
                                  .join("\n")}
                                className={`min-w-16 rounded-lg border px-2 py-1 text-center ${
                                  loc.occupancyPct >= 90
                                    ? "border-red-300 bg-red-50 text-red-800"
                                    : loc.occupancyPct >= 70
                                      ? "border-amber-300 bg-amber-50 text-amber-800"
                                      : loc.occupied > 0
                                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                        : "bg-slate-50 text-slate-400"
                                }`}
                              >
                                <p className="font-mono text-[11px] font-semibold">
                                  {loc.shelf}-{loc.bin}
                                </p>
                                <p className="text-[11px] tabular-nums">
                                  {loc.occupied > 0 ? loc.occupied : "empty"}
                                  {checked > 0 && ` ✓${checked}`}
                                </p>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
