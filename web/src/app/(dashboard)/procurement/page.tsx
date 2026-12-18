"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  PhoneCall,
  RefreshCw,
  FileText,
  CheckCircle2,
  XCircle,
  Sparkles,
  MessageSquare,
} from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState, Loading } from "@/components/ui/page-header";

interface ReplenishmentRequest {
  id: string;
  currentStock: number;
  reservedStock: number;
  minStockLevel: number;
  recommendedQty: number;
  status: string;
  product: {
    id: string;
    sku: string;
    name: string;
    supplierProducts: Array<{
      unitPrice: string;
      moq: number;
      supplier: {
        id: string;
        name: string;
        phone: string | null;
        leadTimeDays: number;
      };
    }>;
  };
}

interface SupplierCallRecord {
  id: string;
  phoneNumber: string;
  callPurpose: "PURCHASE_QUOTE" | "DELIVERY_FOLLOWUP";
  provider: string;
  isSimulated: boolean;
  status: string;
  durationSeconds: number | null;
  startedAt: string;
  supplier: { id: string; name: string; phone: string | null };
  product: { id: string; sku: string; name: string };
  purchaseOrder: { id: string; poNumber: string } | null;
  transcript: {
    turns: Array<{ speaker: string; text: string; timestamp: string }>;
  } | null;
  quotation: {
    id: string;
    availableQty: number;
    unitPrice: string;
    currency: string;
    moq: number;
    deliveryDays: number;
    additionalCharges: string;
    isRecommended: boolean;
    recommendationReason: string | null;
  } | null;
}

interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  status: string;
  totalAmount: string;
  currency: string;
  notes: string | null;
  createdAt: string;
  supplier: { name: string };
  createdBy: { name: string } | null;
  approvedBy: { name: string } | null;
  items: Array<{
    quantity: number;
    unitPrice: string;
    product: { sku: string; name: string };
  }>;
}

export default function ProcurementPage() {
  const queryClient = useQueryClient();
  const [selectedSuppliers, setSelectedSuppliers] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string | null>(null);

  const { data: repData, isLoading: loadingRequests } = useQuery({
    queryKey: ["procurement-replenishment"],
    queryFn: () =>
      apiFetch<{ requests: ReplenishmentRequest[] }>("/api/procurement/replenishment"),
  });

  const { data: callsData, isLoading: loadingCalls } = useQuery({
    queryKey: ["procurement-calls"],
    queryFn: () => apiFetch<{ calls: SupplierCallRecord[] }>("/api/procurement/calls"),
  });

  const { data: poData, isLoading: loadingPos } = useQuery({
    queryKey: ["procurement-pos"],
    queryFn: () =>
      apiFetch<{ purchaseOrders: PurchaseOrderRecord[] }>("/api/procurement/purchase-orders"),
  });

  const scanLowStock = useMutation({
    mutationFn: () => apiFetch("/api/procurement/replenishment", { method: "POST" }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["procurement-replenishment"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Scan failed"),
  });

  const initiateCalls = useMutation({
    mutationFn: (payload: { replenishmentRequestId: string; supplierIds: string[] }) =>
      apiFetch("/api/procurement/calls", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["procurement-replenishment"] });
      void queryClient.invalidateQueries({ queryKey: ["procurement-calls"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Call failed"),
  });

  const draftPO = useMutation({
    mutationFn: (payload: { quotationId: string; quantity: number }) =>
      apiFetch("/api/procurement/purchase-orders", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["procurement-pos"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "PO draft failed"),
  });

  const decidePO = useMutation({
    mutationFn: (payload: { poId: string; decision: "APPROVE" | "REJECT" }) =>
      apiFetch(`/api/procurement/purchase-orders/${payload.poId}`, {
        method: "PATCH",
        body: JSON.stringify({ decision: payload.decision }),
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["procurement-pos"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Approval failed"),
  });

  const followUpPO = useMutation({
    mutationFn: (purchaseOrderId: string) =>
      apiFetch("/api/procurement/calls", {
        method: "POST",
        body: JSON.stringify({
          callPurpose: "DELIVERY_FOLLOWUP",
          purchaseOrderId,
        }),
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["procurement-calls"] });
      void queryClient.invalidateQueries({ queryKey: ["procurement-pos"] });
    },
    onError: (err) =>
      setError(err instanceof ApiClientError ? err.message : "Follow-up call failed"),
  });

  const canReceive = poData?.purchaseOrders.some((po) => po.status === "APPROVED") ?? false;
  const { data: binsData } = useQuery({
    queryKey: ["all-bins"],
    enabled: canReceive,
    queryFn: async () => {
      const { warehouses } = await apiFetch<{ warehouses: Array<{ id: string; code: string }> }>(
        "/api/warehouses"
      );
      const bins = await Promise.all(
        warehouses.map(async (w) => {
          const { locations } = await apiFetch<{ locations: Array<{ id: string; code: string }> }>(
            `/api/warehouses/${w.id}/locations`
          );
          return locations.map((l) => ({ id: l.id, label: `${w.code} / ${l.code}` }));
        })
      );
      return bins.flat();
    },
  });
  const [receiveBins, setReceiveBins] = useState<Record<string, string>>({});

  const receivePO = useMutation({
    mutationFn: (payload: { poId: string; locationId: string }) =>
      apiFetch(`/api/procurement/purchase-orders/${payload.poId}/receive`, {
        method: "POST",
        body: JSON.stringify({ locationId: payload.locationId }),
      }),
    onSuccess: () => setError(null),
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Receiving failed"),
  });

  function toggleSupplier(reqId: string, supplierId: string) {
    setSelectedSuppliers((prev) => {
      const current = prev[reqId] ?? [];
      const exists = current.includes(supplierId);
      return {
        ...prev,
        [reqId]: exists ? current.filter((id) => id !== supplierId) : [...current, supplierId],
      };
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Procurement & Supplier Voice Automation"
        description="Detect low-stock SKUs, run AI supplier calls, extract quotations, and approve Purchase Orders."
        actions={
          <Button
            size="sm"
            onClick={() => scanLowStock.mutate()}
            disabled={scanLowStock.isPending}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanLowStock.isPending ? "animate-spin" : ""}`} />
            Scan Low-Stock Products
          </Button>
        }
      />

      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
        <strong>Voice Mode:</strong> When live telephony credentials (Twilio/Exotel) are not
        configured, calls execute in clearly labeled <strong>Simulator Mode</strong>. Purchase
        Orders always require explicit manager approval before finalizing.
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* 1. Replenishment Requests */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PhoneCall className="h-4 w-4 text-primary" />
            1. Replenishment Queue & Supplier Calling
          </CardTitle>
          <CardDescription>
            Select linked suppliers with phone numbers to initiate AI procurement calls.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingRequests ? (
<Loading />
) : !repData?.requests.length ? (
            <EmptyState
              icon={PhoneCall}
              title="No open replenishment requests"
              description="Click Scan Low-Stock Products above to detect items below their minimum threshold."
            />
          ) : (
            <div className="space-y-4">
              {repData.requests.map((req) => {
                const chosen = selectedSuppliers[req.id] ?? [];
                return (
                  <div key={req.id} className="rounded-md border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-slate-500">
                          {req.product.sku}
                        </span>{" "}
                        <span className="text-sm font-semibold text-slate-900">
                          {req.product.name}
                        </span>
                        <div className="mt-0.5 text-xs text-slate-500">
                          Available: {req.currentStock - req.reservedStock} • Threshold:{" "}
                          {req.minStockLevel} • Recommended Order:{" "}
                          <strong>{req.recommendedQty}</strong>
                        </div>
                      </div>
                      <Badge variant="outline">{req.status}</Badge>
                    </div>

                    <div className="mt-3 space-y-2">
                      {!req.product.supplierProducts.length ? (
                        <p className="text-xs text-amber-700">
                          No suppliers linked to this product yet. Link a supplier on the Suppliers
                          page first.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {req.product.supplierProducts.map((sp) => {
                            const checked = chosen.includes(sp.supplier.id);
                            return (
                              <label
                                key={sp.supplier.id}
                                className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-xs ${
                                  checked ? "border-primary bg-primary/5" : "bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSupplier(req.id, sp.supplier.id)}
                                />
                                <span className="font-medium">{sp.supplier.name}</span>
                                <span className="text-slate-500">
                                  ({sp.supplier.phone ?? "No phone"})
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {req.product.supplierProducts.length > 0 && (
                      <div className="mt-3">
                        <Button
                          size="sm"
                          disabled={chosen.length === 0 || initiateCalls.isPending}
                          onClick={() =>
                            initiateCalls.mutate({
                              replenishmentRequestId: req.id,
                              supplierIds: chosen,
                            })
                          }
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                          {initiateCalls.isPending
                            ? "Calling Suppliers..."
                            : `Call Selected (${chosen.length})`}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Call Transcripts & Extracted Quotations */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-primary" />
            2. AI Call Transcripts & Extracted Quotations
          </CardTitle>
          <CardDescription>
            Structured quotations extracted from supplier conversations and ranked by cost, speed,
            availability, and reliability.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingCalls ? (
<Loading />
) : !callsData?.calls.length ? (
            <EmptyState
              icon={MessageSquare}
              title="No supplier calls yet"
              description="Initiate an AI supplier call above to view transcripts and extracted quotes."
            />
          ) : (
            <div className="space-y-4">
              {callsData.calls.map((call) => (
                <div key={call.id} className="rounded-md border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{call.supplier.name}</span>{" "}
                      <span className="font-mono text-xs text-slate-500">{call.phoneNumber}</span>
                      <div className="text-xs text-slate-500">
                        Product: {call.product.sku} — {call.product.name}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">
                        {call.callPurpose === "DELIVERY_FOLLOWUP"
                          ? "Delivery Follow-up"
                          : "Purchase Quote"}
                      </Badge>
                      {call.isSimulated && <Badge variant="warning">SIMULATED CALL</Badge>}
                      {call.quotation?.isRecommended && (
                        <Badge variant="success" className="gap-1">
                          <Sparkles className="h-3 w-3" />
                          Recommended
                        </Badge>
                      )}
                    </div>
                  </div>

                  {call.transcript && (
                    <div className="mt-3 space-y-1.5 rounded-md bg-slate-50 p-3 text-xs">
                      {call.transcript.turns.map((turn, idx) => (
                        <div key={idx}>
                          <span className="font-semibold text-slate-800">[{turn.speaker}]</span>{" "}
                          <span className="text-slate-700">{turn.text}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {call.quotation && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs">
                      <div className="space-y-1">
                        <div className="font-medium text-slate-900">
                          Quote: ${call.quotation.unitPrice} {call.quotation.currency}/unit • Avail:{" "}
                          {call.quotation.availableQty} • MOQ: {call.quotation.moq} • Delivery:{" "}
                          {call.quotation.deliveryDays}d
                        </div>
                        {call.quotation.recommendationReason && (
                          <div className="text-slate-500">{call.quotation.recommendationReason}</div>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant={call.quotation.isRecommended ? "primary" : "outline"}
                        onClick={() =>
                          draftPO.mutate({
                            quotationId: call.quotation!.id,
                            quantity: Math.max(
                            call.quotation!.moq,
                            repData?.requests.find((r) => r.product.id === call.product.id)
                              ?.recommendedQty ?? 10
                          ),
                          })
                        }
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Draft Purchase Order
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Purchase Order Approval */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            3. Purchase Orders & Manager Approval
          </CardTitle>
          <CardDescription>
            Requires explicit Procurement Manager or Administrator approval.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingPos ? (
<Loading />
) : !poData?.purchaseOrders.length ? (
            <EmptyState
              icon={FileText}
              title="No purchase orders drafted"
              description="Draft a purchase order from a supplier quotation above."
            />
          ) : (
            <div className="space-y-3">
              {poData.purchaseOrders.map((po) => (
                <div
                  key={po.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">
                        {po.poNumber}
                      </span>
                      <Badge
                        variant={
                          po.status === "APPROVED" || po.status === "RECEIVED"
                            ? "success"
                            : po.status === "REJECTED"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {po.status}
                      </Badge>
                    </div>
                    <div className="mt-1 text-slate-600">
                      Supplier: {po.supplier.name} • Total: ${po.totalAmount} {po.currency}
                      {po.items[0]
                        ? ` • ${po.items[0].product.sku} × ${po.items[0].quantity}`
                        : ""}
                      {po.notes ? ` • ${po.notes}` : ""}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(po.status === "APPROVED" || po.status === "SENT") && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={followUpPO.isPending}
                        onClick={() => followUpPO.mutate(po.id)}
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Follow-up Call (ETA)
                      </Button>
                    )}
                    {(po.status === "APPROVED" || po.status === "SENT") && (
                      <>
                        <select
                          aria-label={`Bin to receive ${po.poNumber} into`}
                          className="h-8 rounded-md border border-input bg-card px-2 text-xs"
                          value={receiveBins[po.id] ?? ""}
                          onChange={(e) =>
                            setReceiveBins((prev) => ({ ...prev, [po.id]: e.target.value }))
                          }
                        >
                          <option value="">Receive into bin...</option>
                          {binsData?.map((bin) => (
                            <option key={bin.id} value={bin.id}>
                              {bin.label}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          disabled={!receiveBins[po.id] || receivePO.isPending}
                          onClick={() =>
                            receivePO.mutate({ poId: po.id, locationId: receiveBins[po.id]! })
                          }
                        >
                          Receive Goods
                        </Button>
                      </>
                    )}
                    {po.status === "PENDING_APPROVAL" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => decidePO.mutate({ poId: po.id, decision: "APPROVE" })}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve PO
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => decidePO.mutate({ poId: po.id, decision: "REJECT" })}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
