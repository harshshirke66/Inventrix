"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Truck, Plus, Link2, X } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState } from "@/components/ui/page-header";

interface SupplierItem {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  reliabilityScore: number;
  leadTimeDays: number;
  supplierProducts: Array<{
    id: string;
    unitPrice: string;
    currency: string;
    moq: number;
    product: { sku: string; name: string };
  }>;
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
}

export default function SuppliersPage() {
  const queryClient = useQueryClient();
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [leadTimeDays, setLeadTimeDays] = useState("7");

  const [linkSupplierId, setLinkSupplierId] = useState("");
  const [linkProductId, setLinkProductId] = useState("");
  const [unitPrice, setUnitPrice] = useState("10.00");
  const [moq, setMoq] = useState("10");
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => apiFetch<{ suppliers: SupplierItem[] }>("/api/suppliers"),
  });

  const { data: productsData } = useQuery({
    queryKey: ["products-options"],
    queryFn: () => apiFetch<{ products: ProductOption[] }>("/api/products?pageSize=100"),
  });

  const createSupplier = useMutation({
    mutationFn: () =>
      apiFetch("/api/suppliers", {
        method: "POST",
        body: JSON.stringify({
          name,
          contactName,
          email,
          phone,
          leadTimeDays: Number(leadTimeDays),
        }),
      }),
    onSuccess: () => {
      setName("");
      setContactName("");
      setEmail("");
      setPhone("");
      setError(null);
      setShowAddForm(false);
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Failed"),
  });

  const linkProduct = useMutation({
    mutationFn: () =>
      apiFetch("/api/suppliers", {
        method: "POST",
        body: JSON.stringify({
          action: "link_product",
          supplierId: linkSupplierId,
          productId: linkProductId,
          unitPrice: Number(unitPrice),
          moq: Number(moq),
        }),
      }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Failed to link SKU"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers & Vendor Catalog"
        description="Manage vendor profiles, lead times, and product-supplier pricing associations."
        actions={
          <Button size="sm" onClick={() => setShowAddForm((v) => !v)}>
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showAddForm ? "Close Form" : "New Supplier"}
          </Button>
        }
      />

      {showAddForm && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" />
              Add Supplier
            </CardTitle>
            <CardDescription>
              Suppliers registered here are eligible for procurement workflows.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-3 sm:grid-cols-5"
              onSubmit={(e) => {
                e.preventDefault();
                createSupplier.mutate();
              }}
            >
              <Input
                placeholder="Supplier company name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Input
                placeholder="Contact person"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                placeholder="Phone (+1...)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <div className="flex gap-2">
                <Input
                  type="number"
                  min={1}
                  placeholder="Lead days"
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(e.target.value)}
                  className="w-24"
                />
                <Button type="submit" disabled={createSupplier.isPending} className="flex-1">
                  Save
                </Button>
              </div>
            </form>
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-primary" />
            Link Product to Supplier
          </CardTitle>
          <CardDescription>Associate SKUs with unit pricing and minimum order quantities.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-5"
            onSubmit={(e) => {
              e.preventDefault();
              linkProduct.mutate();
            }}
          >
            <select
              className="h-9 rounded-md border border-input bg-card px-3 text-sm"
              value={linkSupplierId}
              onChange={(e) => setLinkSupplierId(e.target.value)}
              required
            >
              <option value="">Select Supplier...</option>
              {data?.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-input bg-card px-3 text-sm"
              value={linkProductId}
              onChange={(e) => setLinkProductId(e.target.value)}
              required
            >
              <option value="">Select Product...</option>
              {productsData?.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Unit Price (USD)"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
            />
            <Input
              type="number"
              min={1}
              placeholder="MOQ"
              value={moq}
              onChange={(e) => setMoq(e.target.value)}
              required
            />
            <Button type="submit" variant="secondary" disabled={linkProduct.isPending}>
              Link SKU
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Registered Suppliers</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-6 text-center text-xs text-slate-500">Loading suppliers...</p>
          ) : !data?.suppliers.length ? (
            <EmptyState
              icon={Truck}
              title="No suppliers registered"
              description="Click New Supplier above to add your first vendor profile."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Supplier</th>
                    <th className="py-2 pr-4 font-medium">Contact</th>
                    <th className="py-2 pr-4 font-medium">Phone / Email</th>
                    <th className="py-2 pr-4 font-medium">Lead Time</th>
                    <th className="py-2 font-medium">Linked Products</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{s.name}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{s.contactName ?? "—"}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {[s.phone, s.email].filter(Boolean).join(" • ") || "—"}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant="outline">{s.leadTimeDays} days</Badge>
                      </td>
                      <td className="py-2.5 text-xs text-slate-600">
                        {s.supplierProducts.length === 0 ? (
                          "—"
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {s.supplierProducts.map((sp) => (
                              <Badge key={sp.id} variant="secondary" className="text-[10px]">
                                {sp.product.sku} (${sp.unitPrice}, MOQ {sp.moq})
                              </Badge>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
