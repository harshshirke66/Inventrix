import { useQuery } from "@tanstack/react-query";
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

export interface Movement {
  id: string;
  type: string;
  quantity: number;
  previousQty: number;
  newQty: number;
  createdAt: string;
  product: { name: string };
  warehouse: { code: string };
  performedBy: { name: string } | null;
}

export const useProducts = () =>
  useQuery({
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
  });

export const useMovements = () =>
  useQuery({
    queryKey: ["movements"],
    queryFn: () =>
      api<{ transactions: Movement[] }>("/api/inventory/transactions?limit=20").then(
        (r) => r.transactions
      ),
  });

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
