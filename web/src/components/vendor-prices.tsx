"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { ProductOption, Vendor } from "@/app/(dashboard)/suppliers/page";
import { apiFetch } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** What this vendor charges. Optional; AI Procurement and new orders use it. */
export function VendorPrices({ vendor, products }: { vendor: Vendor; products: ProductOption[] }) {
  const [productId, setProductId] = useState("");
  const [price, setPrice] = useState("");
  const [moq, setMoq] = useState("1");

  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/suppliers", {
        method: "POST",
        body: JSON.stringify({
          action: "link_product",
          supplierId: vendor.id,
          productId,
          unitPrice: Number(price),
          moq: Number(moq || 1),
          currency: "INR",
        }),
      }),
    onSuccess: () => {
      setProductId("");
      setPrice("");
    },
  });

  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-slate-500">
        Saved prices ({vendor.supplierProducts.length})
      </summary>
      <div className="space-y-2 pt-2">
        <div className="flex flex-wrap gap-1">
          {vendor.supplierProducts.map((p) => (
            <Badge key={p.id} variant="secondary">
              {p.product.name}: ₹{p.unitPrice} (min {p.moq})
            </Badge>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Product to price"
            className="h-10 min-w-48 flex-1 rounded-md border bg-white px-2 text-sm"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
          >
            <option value="">Select product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
          <Input
            type="number"
            min={0.01}
            step="0.01"
            placeholder="Price ₹"
            className="w-28"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <Input
            type="number"
            min={1}
            aria-label="Minimum order"
            placeholder="Minimum"
            className="w-24"
            value={moq}
            onChange={(e) => setMoq(e.target.value)}
          />
          <Button
            variant="outline"
            disabled={!productId || !(Number(price) > 0) || save.isPending}
            onClick={() => save.mutate()}
          >
            Save price
          </Button>
        </div>
      </div>
    </details>
  );
}
