"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Search, Archive, Tag, Package, Plus, X, MapPin } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { ProductForm } from "@/components/product-form";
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
  name: string;
  imageUrl: string | null;
  weight: number | null;
  weightUnit: string;
  inventory: Array<{
    quantity: number;
    location: { code: string; warehouse: { id: string; code: string } };
  }>;
  unitOfMeasure: string;
  minStockLevel: number;
  reorderQuantity: number;
  totalStock: number;
  availableStock: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
  category: { id: string; name: string } | null;
}

function stockByWarehouse(product: ProductItem): Array<[string, number]> {
  const totals = new Map<string, number>();
  for (const { quantity, location } of product.inventory) {
    if (quantity > 0) {
      totals.set(location.warehouse.code, (totals.get(location.warehouse.code) ?? 0) + quantity);
    }
  }
  return [...totals];
}

export default function ProductsPage() {
  const queryClient = useQueryClient();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [page, setPage] = useState(1);
  const [newCategoryName, setNewCategoryName] = useState("");

  const { data: categoriesData } = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiFetch<{ categories: Category[] }>("/api/categories"),
  });

  const { data: productsData, isLoading } = useQuery({
    queryKey: ["products", search, categoryFilter, page],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page) });
      if (search) params.set("search", search);
      if (categoryFilter) params.set("categoryId", categoryFilter);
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

  const archiveProduct = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/products/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Catalog"
        description="Your product catalogue: what you handle and which warehouse holds it."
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
              <CardDescription>Only the name is required. Box barcodes are made when you add stock.</CardDescription>
            </CardHeader>
            <CardContent>
              <ProductForm
                categories={categoriesData?.categories ?? []}
                onCreated={() => setShowCreateForm(false)}
              />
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

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search by name or SKU..."
            className="h-11 pl-10"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          aria-label="Category"
          className="h-11 px-3 text-sm"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All categories</option>
          {categoriesData?.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-96 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : !productsData?.products.length ? (
        <EmptyState
          icon={Package}
          title="No products found"
          description="Press New Product above to add your first one."
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {productsData.products.map((p) => {
            const held = p.inventory.find((i) => i.quantity > 0);
            return (
              <Card key={p.id} className="flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
                <div className="relative flex h-56 items-center justify-center bg-slate-50 p-4">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imageUrl} alt={p.name} className="h-full w-full object-contain" />
                  ) : (
                    <Package className="h-20 w-20 text-slate-300" />
                  )}
                  <Badge
                    variant={!p.totalStock ? "secondary" : p.isLowStock ? "warning" : "success"}
                    className="absolute right-3 top-3"
                  >
                    {!p.totalStock ? "Not stocked" : p.isLowStock ? "Low stock" : "In stock"}
                  </Badge>
                </div>
                <CardContent className="flex flex-1 flex-col gap-4 border-t p-5">
                  <div>
                    <p className="text-xl font-bold capitalize text-slate-900">{p.name}</p>
                    <p className="mt-0.5 font-mono text-sm text-slate-500">{p.sku}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {[p.category?.name ?? "No category", p.weight ? `${p.weight} ${p.weightUnit}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-3xl font-bold tabular-nums text-slate-900">
                      {p.totalStock.toLocaleString("en-IN")}
                      <span className="ml-1.5 text-sm font-medium text-slate-500">{p.unitOfMeasure} in stock</span>
                    </p>
                    {p.totalStock > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {stockByWarehouse(p).map(([code, qty]) => (
                          <Badge key={code} variant="outline">
                            {code}: {qty}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mt-auto flex gap-2">
                    {held ? (
                      <Link
                        href={`/warehouses?warehouse=${held.location.warehouse.id}&find=${encodeURIComponent(p.sku)}`}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-navy text-sm font-semibold text-white hover:opacity-90"
                      >
                        <MapPin className="h-4 w-4" />
                        Show on map
                      </Link>
                    ) : (
                      <Link
                        href="/inventory"
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-white hover:bg-primary/90"
                      >
                        <PackagePlus className="h-4 w-4" />
                        Add stock
                      </Link>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => {
                        if (window.confirm(`Archive ${p.name}? It leaves the catalogue.`)) {
                          archiveProduct.mutate(p.id);
                        }
                      }}
                      aria-label={`Archive ${p.name}`}
                      title="Archive"
                    >
                      <Archive className="h-4 w-4 text-slate-500" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <div>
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
      </div>
    </div>
  );
}
