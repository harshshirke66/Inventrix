"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  PackageSearch,
  Radar,
  ScanBarcode,
  ShieldAlert,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { MisplacedHeatmap, type HeatmapData } from "@/components/misplaced-heatmap";

type Tab = "detective" | "prevention" | "stray" | "evaluation";

interface BootstrapData {
  warehouse: { id: string; code: string; name: string };
  lockers: Array<{
    id: string;
    code: string;
    barcode: string | null;
    row: number | null;
    col: number | null;
    assignedProduct: { id: string; sku: string; barcode: string | null; name: string } | null;
  }>;
  products: Array<{
    id: string;
    sku: string;
    barcode: string | null;
    name: string;
    brand: string | null;
  }>;
  cases: Array<{
    id: string;
    status: string;
    reportedAt: string;
    notes: string | null;
    product: { id: string; sku: string; name: string };
    expectedLocation: { id: string; code: string; barcode: string | null };
    foundLocation: { id: string; code: string } | null;
  }>;
  strayReports: Array<{
    id: string;
    status: string;
    createdAt: string;
    product: { sku: string; name: string };
    foundLocation: { code: string };
  }>;
  attempts: Array<{
    id: string;
    reason: string;
    createdAt: string;
    product: { sku: string; name: string };
    scannedLocation: { code: string };
    expectedLocation: { code: string } | null;
  }>;
}

interface SimResult {
  trials: number;
  headline: string;
  comparison: Array<{
    method: string;
    avg_lockers_checked: number;
    top3_hit_rate_pct: number;
    avg_walking_distance: number;
  }>;
}

export default function MisplacedPage() {
  const [tab, setTab] = useState<Tab>("detective");
  const [data, setData] = useState<BootstrapData | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string>("");
  const [heatmap, setHeatmap] = useState<HeatmapData | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Layer 1 scan state
  const [scanLocker, setScanLocker] = useState("L-014-6");
  const [scanProduct, setScanProduct] = useState("DM-0015");
  const [scanResult, setScanResult] = useState<{
    allowed: boolean;
    reason: string;
    correctLocker?: { code: string; barcode: string | null } | null;
  } | null>(null);

  // Layer 2 raise new case state
  const [newCaseLockerId, setNewCaseLockerId] = useState("");
  const [newCaseProductId, setNewCaseProductId] = useState("");

  // Layer 3 stray state
  const [strayProduct, setStrayProduct] = useState("DM-0015");
  const [strayLocker, setStrayLocker] = useState("L-042");
  const [strayResult, setStrayResult] = useState<{
    matchedCaseId: string | null;
    foundLocker: { code: string };
    assignedLocker: { code: string } | null;
    routeDistance: number | null;
  } | null>(null);

  // Evaluation state
  const [simResult, setSimResult] = useState<SimResult | null>(null);

  const loadBootstrap = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch<BootstrapData>("/api/misplaced/bootstrap");
      setData(res);
      const openCase = res.cases.find((c) => c.status !== "RESOLVED") ?? res.cases[0];
      if (openCase && !selectedCaseId) {
        setSelectedCaseId(openCase.id);
      }
      if (res.lockers[14] && !newCaseLockerId) {
        setNewCaseLockerId(res.lockers[14].id);
        setNewCaseProductId(res.lockers[14].assignedProduct?.id ?? res.products[14]?.id ?? "");
        if (res.lockers[14].barcode) setScanLocker(res.lockers[14].barcode);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to load demo workspace");
    }
  }, [selectedCaseId, newCaseLockerId]);

  const loadHeatmap = useCallback(async (caseId: string) => {
    if (!caseId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ heatmap: HeatmapData }>(
        `/api/misplaced/cases/${caseId}/heatmap`
      );
      setHeatmap(res.heatmap);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "AI service unavailable");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (selectedCaseId) {
      void loadHeatmap(selectedCaseId);
    }
  }, [selectedCaseId, loadHeatmap]);

  async function handleCaseAction(
    action: "CHECK_EMPTY" | "RESET_CHECKS" | "CONFIRM_FOUND",
    lockerId?: string
  ) {
    if (!selectedCaseId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ heatmap?: HeatmapData }>(
        `/api/misplaced/cases/${selectedCaseId}/heatmap`,
        {
          method: "POST",
          body: JSON.stringify(
            action === "RESET_CHECKS" ? { action } : { action, lockerId }
          ),
        }
      );
      if (res.heatmap) {
        setHeatmap(res.heatmap);
      } else {
        await loadBootstrap();
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRaiseCase() {
    if (!data || !newCaseLockerId || !newCaseProductId) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ case: { id: string } }>("/api/misplaced/cases", {
        method: "POST",
        body: JSON.stringify({
          warehouseId: data.warehouse.id,
          productId: newCaseProductId,
          expectedLocationId: newCaseLockerId,
        }),
      });
      await loadBootstrap();
      setSelectedCaseId(res.case.id);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not raise case");
    } finally {
      setBusy(false);
    }
  }

  async function handleValidateScan(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setBusy(true);
    setErrorMsg(null);
    setScanResult(null);
    try {
      const res = await apiFetch<{
        allowed: boolean;
        reason: string;
        correctLocker?: { code: string; barcode: string | null } | null;
      }>("/api/misplaced/validate-scan", {
        method: "POST",
        body: JSON.stringify({
          warehouseId: data.warehouse.id,
          lockerCode: scanLocker,
          productCode: scanProduct,
          quantity: 1,
        }),
      });
      setScanResult(res);
      await loadBootstrap();
    } catch (e) {
      setScanResult({
        allowed: false,
        reason: e instanceof Error ? e.message : "Scan rejected",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReportStray(confirmMove: boolean) {
    if (!data) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        matchedCaseId: string | null;
        foundLocker: { code: string };
        assignedLocker: { code: string } | null;
        routeDistance: number | null;
      }>("/api/misplaced/stray", {
        method: "POST",
        body: JSON.stringify({
          warehouseId: data.warehouse.id,
          productCode: strayProduct,
          foundLockerCode: strayLocker,
          confirmMove,
        }),
      });
      setStrayResult(res);
      await loadBootstrap();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Failed to report stray item");
    } finally {
      setBusy(false);
    }
  }

  async function handleRunSimulation() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<SimResult>("/api/misplaced/simulate", {
        method: "POST",
        body: JSON.stringify({ numTrials: 200, seed: 42 }),
      });
      setSimResult(res);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Simulation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Misplaced-Inventory Detective"
        description="3-layer software-only prevention, probabilistic 10×10 digital twin heatmap, and lost-and-found resolution."
      />

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          variant={tab === "detective" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("detective")}
        >
          <Radar className="mr-1.5 h-4 w-4" />
          Layer 2: AI Detective Heatmap
        </Button>
        <Button
          variant={tab === "prevention" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("prevention")}
        >
          <ScanBarcode className="mr-1.5 h-4 w-4" />
          Layer 1: Two-Scan Prevention
        </Button>
        <Button
          variant={tab === "stray" ? "primary" : "outline"}
          size="sm"
          onClick={() => setTab("stray")}
        >
          <PackageSearch className="mr-1.5 h-4 w-4" />
          Layer 3: Lost & Found
        </Button>
        <Button
          variant={tab === "evaluation" ? "primary" : "outline"}
          size="sm"
          onClick={() => {
            setTab("evaluation");
            if (!simResult) void handleRunSimulation();
          }}
        >
          <BarChart3 className="mr-1.5 h-4 w-4" />
          200-Case Evaluation
        </Button>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* TAB 1: LAYER 2 DETECTIVE HEATMAP */}
      {tab === "detective" && data && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-end gap-4 pt-5">
              <div className="min-w-[260px] flex-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Active Missing Item Case
                </label>
                <select
                  className="mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm"
                  value={selectedCaseId}
                  onChange={(e) => setSelectedCaseId(e.target.value)}
                >
                  {data.cases.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.status}] {c.product.name} — Expected {c.expectedLocation.code}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-[180px]">
                <label className="text-xs font-medium text-muted-foreground">
                  Report Missing Locker
                </label>
                <select
                  className="mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm"
                  value={newCaseLockerId}
                  onChange={(e) => {
                    setNewCaseLockerId(e.target.value);
                    const lk = data.lockers.find((l) => l.id === e.target.value);
                    if (lk?.assignedProduct) setNewCaseProductId(lk.assignedProduct.id);
                  }}
                >
                  {data.lockers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} ({l.barcode})
                    </option>
                  ))}
                </select>
              </div>

              <Button onClick={handleRaiseCase} disabled={busy}>
                Raise Missing Case
              </Button>
            </CardContent>
          </Card>

          {heatmap && (
            <MisplacedHeatmap
              heatmap={heatmap}
              busy={busy}
              onMarkChecked={(id) => handleCaseAction("CHECK_EMPTY", id)}
              onConfirmFound={(id) => handleCaseAction("CONFIRM_FOUND", id)}
              onResetChecks={() => handleCaseAction("RESET_CHECKS")}
            />
          )}
        </div>
      )}

      {/* TAB 2: LAYER 1 TWO-SCAN PREVENTION */}
      {tab === "prevention" && data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Two-Scan Put-Away Validator (with Luhn Check Digit)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleValidateScan} className="space-y-4">
                <div>
                  <label className="text-xs font-medium">
                    1. Scan Locker Barcode (e.g. {data.lockers[14]?.barcode ?? "L-014-6"})
                  </label>
                  <Input
                    value={scanLocker}
                    onChange={(e) => setScanLocker(e.target.value)}
                    placeholder="L-014-6"
                    className="mt-1 font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium">
                    2. Scan Product SKU / Barcode (e.g. DM-0015 matches L-014; DM-0042 mismatches)
                  </label>
                  <Input
                    value={scanProduct}
                    onChange={(e) => setScanProduct(e.target.value)}
                    placeholder="DM-0015"
                    className="mt-1 font-mono"
                  />
                </div>
                <Button type="submit" disabled={busy}>
                  Verify Two-Scan Put-Away
                </Button>
              </form>

              {scanResult && (
                <div
                  className={`mt-4 rounded-md border p-3 text-sm ${
                    scanResult.allowed
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                      : "border-red-300 bg-red-50 text-red-900"
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {scanResult.allowed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-red-600" />
                    )}
                    {scanResult.allowed ? "Put-Away Confirmed" : "Put-Away Blocked"}
                  </div>
                  <p className="mt-1">{scanResult.reason}</p>
                  {!scanResult.allowed && scanResult.correctLocker && (
                    <p className="mt-1 font-medium">
                      Correct Locker: {scanResult.correctLocker.code} (
                      {scanResult.correctLocker.barcode})
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Blocked Misplacement Attempts</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.attempts.length === 0 ? (
                <p className="text-muted-foreground">No blocked attempts logged yet.</p>
              ) : (
                data.attempts.map((a) => (
                  <div key={a.id} className="rounded border p-2.5">
                    <div className="flex justify-between font-medium">
                      <span>
                        {a.product.name} ({a.product.sku})
                      </span>
                      <Badge variant="outline">Scanned {a.scannedLocation.code}</Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">{a.reason}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: LAYER 3 LOST & FOUND */}
      {tab === "stray" && data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Report Stray / Misplaced Product (Auto-Matches Open Cases)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="text-xs font-medium">Product SKU / Barcode</label>
                <Input
                  value={strayProduct}
                  onChange={(e) => setStrayProduct(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Found at Locker Code</label>
                <Input
                  value={strayLocker}
                  onChange={(e) => setStrayLocker(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleReportStray(false)}
                >
                  Report & Match Case
                </Button>
                <Button disabled={busy} onClick={() => handleReportStray(true)}>
                  Confirm Returned & Close Case
                </Button>
              </div>

              {strayResult && (
                <div className="rounded-md border bg-slate-50 p-3 text-sm space-y-1">
                  <div>
                    Found at: <strong>{strayResult.foundLocker.code}</strong> → Assigned Locker:{" "}
                    <strong>{strayResult.assignedLocker?.code ?? "Unassigned"}</strong>
                    {strayResult.routeDistance !== null && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        ({strayResult.routeDistance} steps route back)
                      </span>
                    )}
                  </div>
                  <div>
                    Hungarian Case Match:{" "}
                    {strayResult.matchedCaseId ? (
                      <Badge>Matched Case {strayResult.matchedCaseId.slice(0, 8)}…</Badge>
                    ) : (
                      <span className="text-muted-foreground">No matching open case</span>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Stray Reports</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {data.strayReports.length === 0 ? (
                <p className="text-muted-foreground">No stray reports yet.</p>
              ) : (
                data.strayReports.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <span className="font-medium">{r.product.name}</span>
                      <span className="ml-2 text-muted-foreground">
                        at {r.foundLocation.code}
                      </span>
                    </div>
                    <Badge variant={r.status === "RESOLVED" ? "default" : "secondary"}>
                      {r.status}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: 200-CASE EVALUATION */}
      {tab === "evaluation" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Injects 200 synthetic misplacements into the 10×10 grid and compares search effort.
            </p>
            <Button onClick={handleRunSimulation} disabled={busy}>
              Re-run 200-Case Simulation
            </Button>
          </div>

          {simResult && (
            <>
              <Card className="border-emerald-300 bg-emerald-50">
                <CardContent className="py-4">
                  <div className="text-lg font-semibold text-emerald-950">
                    {simResult.headline}
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Comparison Table (200 Trials)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-xs text-muted-foreground">
                          <th className="py-2">Method</th>
                          <th className="py-2">Avg Checked</th>
                          <th className="py-2">Top-3 Hit %</th>
                          <th className="py-2">Avg Distance</th>
                        </tr>
                      </thead>
                      <tbody>
                        {simResult.comparison.map((row) => (
                          <tr key={row.method} className="border-b last:border-0">
                            <td className="py-2.5 font-medium">{row.method}</td>
                            <td className="py-2.5">{row.avg_lockers_checked}</td>
                            <td className="py-2.5">{row.top3_hit_rate_pct}%</td>
                            <td className="py-2.5">{row.avg_walking_distance}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Average Lockers Checked</CardTitle>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={simResult.comparison}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="method" tick={{ fontSize: 11 }} />
                        <YAxis />
                        <RechartsTooltip />
                        <Bar dataKey="avg_lockers_checked" fill="#2563eb" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
