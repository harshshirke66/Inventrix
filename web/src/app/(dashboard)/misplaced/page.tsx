"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Radar } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Loading, PageHeader } from "@/components/ui/page-header";
import { FloorView } from "@/components/floor-view";
import { ShelfView } from "@/components/shelf-view";
import { slotsByRack } from "@/lib/shelf-slots";
import { layoutFromRacks, type WarehouseLayout } from "@/lib/warehouse-layout";
import type { Suggestion } from "@/lib/misplaced-score";

interface Case {
  id: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED";
  product: { sku: string; name: string };
  expectedLocation: { id: string; code: string };
  foundLocation: { code: string } | null;
}

type Bin = Parameters<typeof slotsByRack>[0][number] & { id: string };

const selectClass = "h-9 w-full rounded-md border bg-white px-2 text-sm";
const isOpen = (c: Case) => c.status === "OPEN" || c.status === "IN_PROGRESS";

export default function MisplacedPage() {
  const [warehouseId, setWarehouseId] = useState("");
  const [caseId, setCaseId] = useState("");
  const [stock, setStock] = useState("");
  const [picked, setPicked] = useState("");
  const [rackId, setRackId] = useState<string | null>(null);

  const warehouses = useQuery({
    queryKey: ["warehouses"],
    queryFn: () =>
      apiFetch<{ warehouses: Array<{ id: string; code: string; name: string }> }>(
        "/api/warehouses"
      ),
  });
  const activeId = warehouseId || warehouses.data?.warehouses[0]?.id || "";

  const detail = useQuery({
    queryKey: ["warehouse-locations", activeId],
    enabled: Boolean(activeId),
    queryFn: () =>
      apiFetch<{ warehouse: { layout: WarehouseLayout | null }; locations: Bin[] }>(
        `/api/warehouses/${activeId}/locations`
      ),
  });
  const cases = useQuery({
    queryKey: ["missing-cases", activeId],
    enabled: Boolean(activeId),
    queryFn: () => apiFetch<{ cases: Case[] }>(`/api/misplaced/cases?warehouseId=${activeId}`),
  });
  const selected = cases.data?.cases.find((c) => c.id === caseId) ?? cases.data?.cases.find(isOpen);
  const searching = selected && isOpen(selected) ? selected : undefined;
  const search = useQuery({
    queryKey: ["missing-search", searching?.id],
    enabled: Boolean(searching),
    queryFn: () =>
      apiFetch<{ suggestions: Suggestion[]; checked: number }>(
        `/api/misplaced/cases/${searching!.id}`
      ),
  });

  // Errors are reported, and every query re-read, by the app's mutation cache.
  const report = useMutation({
    mutationFn: () => {
      const [productId, locationId] = stock.split("|");
      return apiFetch<{ case: { id: string } }>("/api/misplaced/cases", {
        method: "POST",
        body: JSON.stringify({ productId, locationId }),
      });
    },
    onSuccess: (data) => {
      setCaseId(data.case.id);
      setStock("");
      setPicked("");
    },
  });
  const act = useMutation({
    mutationFn: (body: { action: string; locationId?: string; leftThere?: boolean }) =>
      apiFetch(`/api/misplaced/cases/${searching!.id}`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => setPicked(""),
  });
  const demo = useMutation({
    mutationFn: () => apiFetch<{ warehouseId: string }>("/api/misplaced/demo", { method: "POST" }),
    onSuccess: (data) => setWarehouseId(data.warehouseId),
  });

  const locations = detail.data?.locations ?? [];
  const layout = detail.data && (detail.data.warehouse.layout ?? layoutFromRacks(locations));
  const slots = slotsByRack(locations);
  const suggestions = searching ? (search.data?.suggestions ?? []) : [];
  const targetId = picked || suggestions[0]?.binId || "";
  const target = locations.find((l) => l.id === targetId);
  const busy = act.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Detective"
        description="Report what is missing and get the bins worth searching, best first."
        actions={
          <Button
            variant="outline"
            disabled={demo.isPending}
            onClick={() => {
              const ok = window.confirm(
                "This adds a demo warehouse and 300 made-up products to your workspace. Continue?"
              );
              if (ok) demo.mutate();
            }}
          >
            {demo.isPending ? "Adding..." : "Add demo data"}
          </Button>
        }
      />

      {warehouses.isLoading ? (
        <Loading />
      ) : !activeId ? (
        <EmptyState
          icon={Radar}
          title="No warehouse yet"
          description="Create a warehouse and add stock, or add the demo data."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Report a missing item</CardTitle>
                <CardDescription>Pick the bin it should be in but is not.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <select
                  aria-label="Warehouse"
                  className={selectClass}
                  value={activeId}
                  onChange={(e) => {
                    setWarehouseId(e.target.value);
                    setCaseId("");
                    setPicked("");
                    setStock("");
                  }}
                >
                  {warehouses.data?.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Missing stock"
                  className={selectClass}
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                >
                  <option value="">Select product and bin</option>
                  {locations.flatMap((l) =>
                    l.inventory
                      .filter((i) => i.quantity > 0)
                      .map((i) => (
                        <option key={`${i.product.id}|${l.id}`} value={`${i.product.id}|${l.id}`}>
                          {l.code} · {i.product.name}
                        </option>
                      ))
                  )}
                </select>
                <Button disabled={!stock || report.isPending} onClick={() => report.mutate()}>
                  Find it
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Cases</CardTitle>
              </CardHeader>
              <CardContent className="max-h-64 space-y-1.5 overflow-y-auto">
                {cases.isLoading && <Loading />}
                {cases.data?.cases.length === 0 && (
                  <p className="text-xs text-slate-500">Nothing has been reported missing.</p>
                )}
                {cases.data?.cases.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCaseId(c.id);
                      setPicked("");
                    }}
                    className={`w-full rounded-md border p-2 text-left text-xs ${
                      c.id === selected?.id ? "border-primary bg-primary/5" : ""
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <b className="text-slate-900">{c.product.name}</b>
                      <Badge variant="outline">{c.status}</Badge>
                    </span>
                    <span className="text-slate-500">
                      Missing from {c.expectedLocation.code}
                      {c.foundLocation && `, found in ${c.foundLocation.code}`}
                    </span>
                  </button>
                ))}
              </CardContent>
            </Card>

            {searching && (
              <Card>
                <CardHeader>
                  <CardTitle>Search these bins</CardTitle>
                  <CardDescription>{search.data?.checked ?? 0} already checked</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {search.isLoading && <Loading />}
                  {suggestions.map((s, i) => (
                    <div
                      key={s.binId}
                      className={`space-y-1 rounded-md border p-2 text-xs ${
                        s.binId === targetId ? "border-red-500 bg-red-50" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className="w-full text-left"
                        onClick={() => setPicked(s.binId)}
                      >
                        <b className="text-slate-900">
                          {i + 1}. {s.code}
                        </b>{" "}
                        <span className="text-slate-500">score {s.score}</span>
                        <span className="block text-slate-600">{s.reasons.join(". ")}</span>
                      </button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => act.mutate({ action: "NOT_HERE", locationId: s.binId })}
                      >
                        Not here
                      </Button>
                    </div>
                  ))}

                  <label className="block text-xs text-slate-600">
                    Found it? In which bin?
                    <select
                      className={selectClass}
                      value={targetId}
                      onChange={(e) => setPicked(e.target.value)}
                    >
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busy || !target}
                      onClick={() => act.mutate({ action: "FOUND", locationId: targetId })}
                    >
                      Put it back
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || !target || targetId === searching.expectedLocation.id}
                      onClick={() =>
                        act.mutate({ action: "FOUND", locationId: targetId, leftThere: true })
                      }
                    >
                      Left it there
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => act.mutate({ action: "START_OVER" })}
                    >
                      Start over
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => act.mutate({ action: "DISMISS" })}
                    >
                      Close case
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <Card>
            <CardContent className="space-y-3 pt-4">
              {!layout ? (
                <Loading />
              ) : (
                <>
                  <FloorView
                    defaultView="3D"
                    layout={layout}
                    slots={slots}
                    highlight={[...new Set(suggestions.map((s) => s.rack))]}
                    zoomTo={target?.rack}
                    target={target?.code}
                    selectedId={rackId}
                    onSelect={setRackId}
                  />
                  {target && slots[target.rack] && (
                    <ShelfView rack={target.rack} slots={slots[target.rack]!} mark={target.code} />
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
