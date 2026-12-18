"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Camera, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LabelProduct } from "@/components/barcode-label";

const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm";
const PHOTO_SIDE = 800;
const UNITS = ["kg", "g", "mg", "L", "ml", "ton", "lb"];

/** Phone photos are several megabytes; a label-sized record only needs a small copy. */
async function shrinkPhoto(file: File): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-xs font-medium text-slate-700">
      {label}
      {children}
    </label>
  );
}

export function ProductForm({
  categories,
  onCreated,
}: {
  categories: Array<{ id: string; name: string }>;
  onCreated: (product: LabelProduct) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [weight, setWeight] = useState("");
  const [weightUnit, setWeightUnit] = useState("kg");
  const [customUnit, setCustomUnit] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [uom, setUom] = useState("UNIT");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [minStock, setMinStock] = useState("10");
  const [reorderQty, setReorderQty] = useState("50");
  const [warehouseId, setWarehouseId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [photoError, setPhotoError] = useState<string | null>(null);

  const { data: warehouses } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () =>
      apiFetch<{ warehouses: Array<{ id: string; code: string; name: string }> }>("/api/warehouses"),
  });
  const { data: bins } = useQuery({
    queryKey: ["warehouse-locations", warehouseId],
    enabled: Boolean(warehouseId),
    queryFn: () =>
      apiFetch<{ locations: Array<{ id: string; code: string; availableCapacity: number }> }>(
        `/api/warehouses/${warehouseId}/locations`
      ),
  });
  // Emptiest bins first, so the top suggestion always has room.
  const sorted = [...(bins?.locations ?? [])].sort(
    (a, b) => b.availableCapacity - a.availableCapacity || a.code.localeCompare(b.code)
  );

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ product: LabelProduct }>("/api/products", {
        method: "POST",
        body: JSON.stringify({
          name,
          description: description || undefined,
          weight: weight ? Number(weight) : undefined,
          weightUnit: weightUnit.trim() || undefined,
          photo: photo ?? undefined,
          sku: sku || undefined,
          barcode,
          categoryId,
          unitOfMeasure: uom || "UNIT",
          minStockLevel: Number(minStock),
          reorderQuantity: Number(reorderQty),
          stock:
            locationId && Number(quantity) > 0
              ? { locationId, quantity: Number(quantity) }
              : undefined,
        }),
      }),
    onSuccess: ({ product }) => onCreated(product),
    onError: () => {},
  });

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative h-36 w-36 shrink-0">
          <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-md border border-dashed bg-slate-50 text-xs text-slate-500">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="Product preview" className="h-full w-full object-cover" />
            ) : (
              <>
                <Camera className="h-6 w-6" />
                Add photo
              </>
            )}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  setPhoto(await shrinkPhoto(file));
                  setPhotoError(null);
                } catch {
                  setPhotoError("That image could not be read. Use a JPG or PNG.");
                }
              }}
            />
          </label>
          {photo && (
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => setPhoto(null)}
              className="absolute right-1 top-1 rounded-full bg-white p-1 shadow"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <div className="flex-1 space-y-3">
          <Field label="Product name *">
            <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </Field>
          <Field label="Details (optional)">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={1000}
              rows={3}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm"
            />
          </Field>
        </div>
      </div>
      {photoError && <p className="text-xs text-red-600">{photoError}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Weight / volume">
          <div className="flex gap-2">
            <Input
              type="number"
              min={0}
              step="any"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
            />
            <select
              className={`${SELECT} w-24 shrink-0`}
              aria-label="Weight or volume unit"
              value={customUnit ? "custom" : weightUnit}
              onChange={(e) => {
                const custom = e.target.value === "custom";
                setCustomUnit(custom);
                setWeightUnit(custom ? "" : e.target.value);
              }}
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
              <option value="custom">Other...</option>
            </select>
          </div>
          {customUnit && (
            <Input
              maxLength={12}
              required
              aria-label="Your own unit"
              placeholder="Your unit (e.g. gallon)"
              value={weightUnit}
              onChange={(e) => setWeightUnit(e.target.value)}
            />
          )}
        </Field>
        <Field label="Category">
          <select className={SELECT} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Unit">
          <Input value={uom} onChange={(e) => setUom(e.target.value)} />
        </Field>
        <Field label="SKU (blank = automatic)">
          <Input value={sku} onChange={(e) => setSku(e.target.value)} />
        </Field>
        <Field label="Barcode (blank = generate)">
          <Input value={barcode} onChange={(e) => setBarcode(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Min stock">
            <Input type="number" min={0} value={minStock} onChange={(e) => setMinStock(e.target.value)} />
          </Field>
          <Field label="Reorder qty">
            <Input type="number" min={1} value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} />
          </Field>
        </div>
      </div>

      <fieldset className="grid gap-3 rounded-md border p-3 sm:grid-cols-3">
        <legend className="px-1 text-xs font-semibold text-slate-700">Opening stock (optional)</legend>
        <Field label="Warehouse">
          <select
            className={SELECT}
            value={warehouseId}
            onChange={(e) => {
              setWarehouseId(e.target.value);
              setLocationId("");
            }}
          >
            <option value="">None</option>
            {warehouses?.warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.code} — {w.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Bin (emptiest first)">
          <select
            className={SELECT}
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            disabled={!warehouseId}
            required={Number(quantity) > 0}
          >
            <option value="">Select bin...</option>
            {sorted.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} ({b.availableCapacity} free)
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity">
          <Input
            type="number"
            min={0}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required={Boolean(locationId)}
          />
        </Field>
      </fieldset>

      <Button type="submit" disabled={create.isPending}>
        {create.isPending ? "Saving..." : "Save product & make barcode"}
      </Button>
      {create.error && <p className="text-xs text-red-600">{create.error.message}</p>}
    </form>
  );
}
