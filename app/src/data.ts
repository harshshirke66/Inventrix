import { useCallback } from "react";
import { router, useFocusEffect } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./api";

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  unitOfMeasure: string;
  minStockLevel: number;
  totalStock: number;
  availableStock: number;
  inventory: Array<{
    quantity: number;
    reservedQuantity: number;
    location: { id: string; code: string; warehouse: { id: string; code: string; name: string } };
  }>;
}

export interface Box {
  id: string;
  code: string;
  quantity: number;
  scannedAt: string | null;
  removedAt: string | null;
  product: { id?: string; name: string; sku: string; unitOfMeasure: string };
  location: { code: string; warehouse: { id: string; code: string; name: string } };
}

export interface Suggestion {
  locationId: string;
  code: string;
  score: number;
  parts: { same: number; distance: number; weight: number; space: number };
  reasons: string[];
}

export interface MissingCase {
  id: string;
  warehouseId: string;
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED";
  product: { id: string; sku: string; name: string };
  expectedLocation: { id: string; code: string };
  foundLocation: { code: string } | null;
}

export const isOpen = (c: MissingCase) => c.status === "OPEN" || c.status === "IN_PROGRESS";

export interface Movement {
  id: string;
  type: string;
  quantity: number;
  previousQty: number;
  newQty: number;
  createdAt: string;
  reason: string | null;
  product: { sku: string; name: string };
  warehouse: { code: string; name: string };
  fromLocation: { code: string } | null;
  toLocation: { code: string } | null;
  performedBy: { name: string } | null;
}

/** Stock is added on the website, so what is on screen is re-read on every visit. */
function useFresh<T extends { refetch: () => unknown }>(query: T): T {
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch])
  );
  return query;
}

/** Boxes that have stock and a barcode but no worker has scanned yet. */
export const useToScan = () =>
  useFresh(
    useQuery({
      queryKey: ["boxes", "pending"],
      queryFn: () => api<{ boxes: Box[] }>("/api/boxes?pending=1").then((r) => r.boxes),
      refetchInterval: 15_000,
    })
  );

export const useCheckedIn = () =>
  useFresh(
    useQuery({
      queryKey: ["boxes", "checked"],
      queryFn: () => api<{ boxes: Box[] }>("/api/boxes?checked=1").then((r) => r.boxes),
    })
  );

export const useMissingCases = (enabled = true) =>
  useFresh(
    useQuery({
      enabled,
      queryKey: ["missing-cases"],
      queryFn: () => api<{ cases: MissingCase[] }>("/api/misplaced/cases").then((r) => r.cases),
    })
  );

/** Opens a case for a product that is not in its bin, or the one already open for it. */
export const useReportMissing = () =>
  useMutation({
    mutationFn: (body: { productId: string; locationId: string }) =>
      api<{ case: { id: string } }>("/api/misplaced/cases", { method: "POST", body }),
    onSuccess: (r) => router.push({ pathname: "/missing/[id]", params: { id: r.case.id } }),
  });

/** The bins that hold a product right now. */
export const placesOf = (p: Product) => p.inventory.filter((i) => i.quantity > 0);

export const useProducts = () =>
  useFresh(useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const all: Product[] = [];
      for (let page = 1, pages = 1; page <= pages; page++) {
        const res = await api<{ products: Product[]; pagination: { totalPages: number } }>(
          `/api/products?pageSize=100&page=${page}`
        );
        all.push(...res.products);
        pages = res.pagination.totalPages;
      }
      return all;
    },
  }));

export const useMovements = () =>
  useFresh(useQuery({
    queryKey: ["movements"],
    queryFn: () =>
      api<{ transactions: Movement[] }>("/api/inventory/transactions?limit=20").then(
        (r) => r.transactions
      ),
  }));

export type Status = "ok" | "low" | "out" | "new";

export function statusOf(p: Product): Status {
  if (!p.inventory.length) return "new";
  if (p.availableStock <= 0) return "out";
  return p.availableStock <= p.minStockLevel ? "low" : "ok";
}

export function describeMovement(m: Movement): string {
  if (m.type === "TRANSFER") return `Moved ${m.quantity}`;
  if (m.type === "ADJUSTMENT") return `Count ${m.previousQty} → ${m.newQty}`;
  return `${m.newQty > m.previousQty ? "Added" : "Removed"} ${m.quantity}`;
}
