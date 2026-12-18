"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Search, Archive, Tag, Barcode, Package, Plus, X } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState } from "@/components/ui/page-header";

interface Category {
  id: string;
  name: string;
}

interface ProductItem {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  unitOfMeasure: string;
  minStockLevel: number;
  reorderQuantity: number;
  totalStock: number;
  availableStock: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  category: { id: string; name: string } | null;
}

export default function ProductsPage() {
  const queryClient = useQueryClient();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [barcodeQuery, setBarcodeQuery] = useState("");
  const [barcodeResult, setBarcodeResult] = useState<ProductItem | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);

  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [uom, setUom] = useState("UNIT");
  const [minStock, setMinStock] = useState("10");
  const [reorderQty, setReorderQty] = useState("50");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch<{ categories: Category[] }>("/api/categories"),
  });

  const { data: productsData, isLoading } = useQuery({
    queryKey: ["products", search, categoryFilter, lowStockOnly, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page) });
      if (search) params.set("search", search);
      if (categoryFilter) params.set("categoryId", categoryFilter);
      if (lowStockOnly) params.set("lowStockOnly", "true");
      return apiFetch<{ products: ProductItem[]; pagination: { totalPages: number } }>(
        `/api/products?${params.toString()}`
      );
    },
  });

  const createCategory = useMutation({
    mutationFn: () =>
      apiFetch("/api/categories", {
        method: "POST",
        body: JSON.stringify({ name: newCategoryName }),
      }),
    onSuccess: () => {
      setNewCategoryName("");
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
  });

  const createProduct = useMutation({
    mutationFn: () =>
      apiFetch("/api/products", {
        method: "POST",
        body: JSON.stringify({
          sku,
          barcode,
          name,
          categoryId,
          unitOfMeasure: uom,
          minStockLevel: Number(minStock),
          reorderQuantity: Number(reorderQty),
        }),
      }),
    onSuccess: () => {
      setSku("");
      setBarcode("");
      setName("");
      setError(null);
      setShowCreateForm(false);
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Failed to create product");
    },
  });

  const archiveProduct = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/products/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
  });

  async function handleBarcodeLookup(e: React.FormEvent) {
    e.preventDefault();
    setBarcodeError(null);
    setBarcodeResult(null);
    if (!barcodeQuery.trim()) return;
    try {
      const res = await apiFetch<{ product: ProductItem }>(
        `/api/products/barcode/${encodeURIComponent(barcodeQuery.trim())}`
      );
      setBarcodeResult(res.product);
    } catch (err) {
      setBarcodeError(err instanceof ApiClientError ? err.message : "Lookup failed");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Catalog"
        description="Manage SKUs, barcodes, categories, and replenishment thresholds."
        actions={
          <Button onClick={() => setShowCreateForm((v) => !v)} size="sm">
            {showCreateForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showCreateForm ? "Close Form" : "New Product"}
          </Button>
        }
      />

      {showCreateForm && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PackagePlus className="h-4 w-4 text-primary" />
                Register Product
              </CardTitle>
              <CardDescription>SKUs and barcodes are validated for uniqueness.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3 sm:grid-cols-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  createProduct.mutate();
                }}
              >
                <Input
                  placeholder="SKU (e.g. SKU-1001)"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  required
                />
                <Input
                  placeholder="Barcode (optional)"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                />
                <Input
                  placeholder="Product name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                <select
                  className="h-9 rounded-md border border-input bg-card px-3 text-sm"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">Uncategorized</option>
                  {categoriesData?.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Input
                  placeholder="Unit (UNIT, BOX, KG)"
                  value={uom}
                  onChange={(e) => setUom(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="number"
                    min={0}
                    placeholder="Min stock"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                  />
                  <Input
                    type="number"
                    min={1}
                    placeholder="Reorder qty"
                    value={reorderQty}
                    onChange={(e) => setReorderQty(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" disabled={createProduct.isPending}>
                    {createProduct.isPending ? "Saving..." : "Create Product"}
                  </Button>
                </div>
              </form>
              {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-primary" />
                Categories
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newCategoryName.trim()) createCategory.mutate();
                }}
              >
                <Input
                  placeholder="New category name"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  required
                />
                <Button type="submit" variant="secondary" disabled={createCategory.isPending}>
                  Add
                </Button>
              </form>
              <div className="flex flex-wrap gap-1.5">
                {categoriesData?.categories.map((c) => (
                  <Badge key={c.id} variant="outline">
                    {c.name}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Barcode className="h-4 w-4 text-primary" />
            <CardTitle>Barcode Lookup</CardTitle>
          </div>
          <form onSubmit={handleBarcodeLookup} className="flex items-center gap-2">
            <Input
              placeholder="Scan or type barcode / SKU..."
              className="h-8 w-64 text-xs"
              value={barcodeQuery}
              onChange={(e) => setBarcodeQuery(e.target.value)}
            />
            <Button type="submit" size="sm" variant="outline">
              Lookup
            </Button>
          </form>
        </CardHeader>
        {(barcodeResult || barcodeError) && (
          <CardContent className="pt-0">
            {barcodeError ? (
              <p className="text-xs text-red-600">{barcodeError}</p>
            ) : (
              barcodeResult && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-mono font-semibold">{barcodeResult.sku}</span> —{" "}
                    <span className="font-medium text-slate-900">{barcodeResult.name}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">
                      Available: {barcodeResult.availableStock} {barcodeResult.unitOfMeasure}
                    </Badge>
                  </div>
                </div>
              )
            )}
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Active Products</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <Input
                placeholder="Search SKU, name, barcode..."
                className="h-8 w-56 pl-8 text-xs"
                value={search}
                onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              />
            </div>
            <select
              className="h-8 rounded-md border border-input bg-card px-2 text-xs"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Categories</option>
              {categoriesData?.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <Button
              variant={lowStockOnly ? "primary" : "outline"}
              size="sm"
              onClick={() => {
              setLowStockOnly((v) => !v);
              setPage(1);
            }}
            >
              Low Stock Only
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-6 text-center text-xs text-slate-500">Loading products...</p>
          ) : !productsData?.products.length ? (
            <EmptyState
              icon={Package}
              title="No products found"
              description="Click New Product above to register your first SKU and barcode."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">SKU</th>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Barcode</th>
                    <th className="py-2 pr-4 font-medium">Category</th>
                    <th className="py-2 pr-4 font-medium">Available / Min</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 font-medium">Archive</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {productsData.products.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 pr-4 font-mono text-xs font-medium text-slate-900">
                        {p.sku}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{p.name}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">
                        {p.barcode ? (
                          <span className="inline-flex items-center gap-1">
                            <Barcode className="h-3.5 w-3.5" />
                            {p.barcode}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">{p.category?.name ?? "—"}</td>
                      <td className="py-2.5 pr-4 tabular-nums text-slate-700">
                        {p.availableStock} / {p.minStockLevel} {p.unitOfMeasure}
                      </td>
                      <td className="py-2.5 pr-4">
                        {p.isOutOfStock ? (
                          <Badge variant="destructive">Out of Stock</Badge>
                        ) : p.isLowStock ? (
                          <Badge variant="warning">Low Stock</Badge>
                        ) : (
                          <Badge variant="success">Healthy</Badge>
                        )}
                      </td>
                      <td className="py-2.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => archiveProduct.mutate(p.id)}
                          aria-label={`Archive ${p.sku}`}
                        >
                          <Archive className="h-3.5 w-3.5 text-slate-500" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(productsData?.pagination.totalPages ?? 1) > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-xs text-slate-600">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span>
                Page {page} of {productsData?.pagination.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= (productsData?.pagination.totalPages ?? 1)}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
