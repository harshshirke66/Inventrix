"use client";

import { useState } from "react";
import { CheckCircle2, Warehouse as WarehouseIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StorageSetup, StorageSummary } from "@/components/storage-setup";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { DEFAULT_STORAGE, storagePayload, storageProblem } from "@/lib/storage-setup";

/** New warehouse form with the same storage options as the registration wizard. */
export function WarehouseForm({ onCreated }: { onCreated: (warehouseId: string) => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [storage, setStorage] = useState(DEFAULT_STORAGE);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  /** `withStorage` false creates a bare warehouse whose bins are added later. */
  async function create(withStorage: boolean) {
    const details = { code: code.trim().toUpperCase(), name: name.trim() };
    if (details.code.length < 2 || details.name.length < 2) {
      setError("Enter a warehouse code and name (at least 2 characters each).");
      return;
    }
    const problem = withStorage ? storageProblem(storage) : null;
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const { warehouse } = await apiFetch<{ warehouse: { id: string } }>(
        withStorage ? "/api/onboarding/warehouse" : "/api/warehouses",
        {
          method: "POST",
          body: JSON.stringify(
            withStorage
              ? {
                  warehouseCode: details.code,
                  warehouseName: details.name,
                  address: address.trim() || undefined,
                  ...storagePayload(storage),
                }
              : { ...details, address: address.trim() || undefined }
          ),
        }
      );
      onCreated(warehouse.id);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to create warehouse");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <WarehouseIcon className="h-4 w-4 text-primary" />
          Register Warehouse
        </CardTitle>
        <CardDescription>Type rack counts, or upload a photo or blueprint</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="max-w-3xl space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void create(true);
          }}
          // Enter in a text box must not provision a half-filled warehouse.
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              placeholder="Code (e.g. WH-01)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
            <Input
              placeholder="Warehouse name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              placeholder="Address (optional)"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <StorageSetup value={storage} onChange={setStorage} />

          <div className="space-y-2.5 rounded-md border bg-slate-50 p-4 text-xs">
            <StorageSummary value={storage} />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void create(false)}>
              Create empty, add bins later
            </Button>
            <Button type="submit" disabled={busy}>
              <CheckCircle2 className="h-4 w-4" />
              {busy ? "Creating..." : "Provision Warehouse"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
