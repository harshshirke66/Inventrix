"use client";

import { useEffect, useMemo, useState } from "react";
import { FileText, Plus, Sparkles, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ELEMENT_STYLES, FloorPlanLegend } from "@/components/floor-plan";
import { FloorView } from "@/components/floor-view";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import {
  countLayoutBins,
  ELEMENT_TYPES,
  isStorage,
  nextLabel,
  type ElementType,
  type LayoutElement,
  type WarehouseLayout,
} from "@/lib/warehouse-layout";

const MAX_FILES = 3;
/** Keeps the request under serverless body limits (about 4.5 MB). */
const MAX_UPLOAD_CHARS = 4_000_000;

interface Upload {
  mime_type: string;
  data: string;
  /** Width divided by height, for images. */
  aspect?: number;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Shrinks photos to at most 1600px; PDFs are sent as they are. */
async function toUpload(file: File): Promise<Upload> {
  if (file.type === "application/pdf") {
    const url = await readAsDataUrl(file);
    return { mime_type: file.type, data: url.slice(url.indexOf(",") + 1) };
  }
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.8);
  return {
    mime_type: "image/jpeg",
    data: url.slice(url.indexOf(",") + 1),
    aspect: canvas.width / canvas.height,
  };
}

interface LayoutBuilderProps {
  layout: WarehouseLayout;
  onChange: (layout: WarehouseLayout) => void;
}

export function LayoutBuilder({ layout, onChange }: LayoutBuilderProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState("");
  const [aiNotes, setAiNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected = layout.elements.find((e) => e.id === selectedId);
  const [manual, setManual] = useState(false);
  const showMap = manual || layout.elements.length > 0;

  // A thumbnail for each chosen image; PDFs get an icon instead.
  const previews = useMemo(
    () => files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : null)),
    [files]
  );
  useEffect(() => () => previews.forEach((url) => url && URL.revokeObjectURL(url)), [previews]);

  function addFiles(list: FileList | null) {
    const picked = Array.from(list ?? []).filter(
      (f) => f.type.startsWith("image/") || f.type === "application/pdf"
    );
    if (!picked.length) return;
    setFiles((current) => [...current, ...picked].slice(0, MAX_FILES));
    setError(null);
  }

  async function analyze() {
    setError(null);
    setBusy(true);
    try {
      const uploads = await Promise.all(files.map(toUpload));
      const images = uploads.map(({ mime_type, data }) => ({ mime_type, data }));
      if (images.reduce((sum, i) => sum + i.data.length, 0) > MAX_UPLOAD_CHARS) {
        setError("Files are too large. Use fewer files or a smaller PDF.");
        return;
      }
      const result = await apiFetch<{ layout: WarehouseLayout; notes: string }>(
        "/api/onboarding/layout",
        { method: "POST", body: JSON.stringify({ images, notes, imageAspect: uploads[0]?.aspect }) }
      );
      onChange(result.layout);
      setAiNotes(result.notes);
      setSelectedId(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not read these files. Use JPG, PNG, WEBP or PDF."
      );
    } finally {
      setBusy(false);
    }
  }

  function update(id: string, patch: Partial<LayoutElement>) {
    onChange({
      ...layout,
      elements: layout.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  }

  function add(type: ElementType) {
    const id = `el-${Date.now()}`;
    const storage = isStorage(type);
    const small = type === "forklift" || type === "worker" || type === "extinguisher";
    onChange({
      ...layout,
      elements: [
        ...layout.elements,
        {
          id,
          type,
          label: nextLabel(type, layout.elements),
          // Step sideways so newly added items do not stack on top of each other.
          x: 4 + (layout.elements.length % 8) * 11,
          y: 40,
          w: small ? 3 : storage ? 8 : 16,
          h: small ? 5 : storage ? 25 : 10,
          shelves: type === "cold" || type === "pallet" ? 1 : 4,
          bins: type === "cold" ? 1 : type === "pallet" ? 4 : 3,
        },
      ],
    });
    setSelectedId(id);
  }

  function numberField(label: string, key: "w" | "h" | "shelves" | "bins", max: number) {
    if (!selected) return null;
    const min = 1;
    return (
      <label className="space-y-1 text-[11px] text-slate-600">
        {label}
        <Input
          type="number"
          min={min}
          max={max}
          className="h-8 text-xs"
          value={selected[key]}
          onChange={(e) => {
            const value = Math.round(Number(e.target.value));
            if (value >= min && value <= max) {
              const patch: Partial<LayoutElement> = { [key]: value };
              if (key === "w") patch.x = Math.min(selected.x, 100 - value);
              if (key === "h") patch.y = Math.min(selected.y, 100 - value);
              update(selected.id, patch);
            }
          }}
        />
      </label>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-2xl border bg-slate-50/70 p-4">
        {files.length < MAX_FILES && (
          <label
            className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-7 text-center transition-colors focus-within:border-primary hover:border-primary hover:bg-red-50/40"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-primary">
              <Upload className="h-6 w-6" />
            </span>
            <span className="text-sm font-semibold text-slate-900">
              {files.length ? "Add another photo" : "Drop a blueprint or photos here"}
            </span>
            <span className="text-xs text-slate-500">
              or click to choose · JPG, PNG, WEBP or PDF · up to {MAX_FILES}
            </span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="sr-only"
              onChange={(e) => {
                addFiles(e.target.files);
                // Lets a removed file be picked again.
                e.target.value = "";
              }}
            />
          </label>
        )}
        {files.length > 0 && (
          <ul className="grid grid-cols-3 gap-3">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`} className="relative overflow-hidden rounded-xl border bg-white">
                <div className="flex h-32 items-center justify-center bg-slate-100">
                  {previews[index] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previews[index]} alt={file.name} className="h-full w-full object-contain" />
                  ) : (
                    <FileText className="h-10 w-10 text-slate-400" />
                  )}
                </div>
                <p className="truncate px-2 py-1.5 text-xs text-slate-600">{file.name}</p>
                <button
                  type="button"
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                  aria-label={`Remove ${file.name}`}
                  className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white text-slate-700 shadow hover:text-primary"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Input
          placeholder="Optional hint, e.g. 6 racks, 30 m x 20 m, fridge near the gate"
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <Button type="button" size="sm" onClick={analyze} disabled={!files.length || busy}>
          <Sparkles className="h-3.5 w-3.5" />
          {busy ? "Reading your warehouse..." : "Generate 2D Map"}
        </Button>
        {error && <p className="text-xs text-red-600">{error}</p>}
        {aiNotes && <p className="text-[11px] text-slate-500">AI note: {aiNotes}</p>}
      </div>

      {!showMap && (
        <button
          type="button"
          onClick={() => setManual(true)}
          className="w-full text-center text-sm font-semibold text-primary hover:underline"
        >
          No photo? Draw the map yourself
        </button>
      )}

      {showMap && (
        <>
      <p className="text-[11px] text-slate-500">
        Check the map against your warehouse. Drag to move, click to edit, or add items.
      </p>
      <FloorView
        layout={layout}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onMove={(id, x, y) => update(id, { x, y })}
      />
      <FloorPlanLegend layout={layout} />

      <div className="flex flex-wrap gap-1.5">
        {ELEMENT_TYPES.map((type) => (
          <Button key={type} type="button" size="sm" variant="outline" onClick={() => add(type)}>
            <Plus className="h-3 w-3" />
            {ELEMENT_STYLES[type].label}
          </Button>
        ))}
      </div>

      {selected && (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
            <span>
              {selected.label} • {ELEMENT_STYLES[selected.type].label}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onChange({
                  ...layout,
                  elements: layout.elements.filter((e) => e.id !== selected.id),
                });
                setSelectedId(null);
              }}
            >
              <Trash2 className="h-3 w-3" />
              Remove
            </Button>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {numberField("Width %", "w", 100)}
            {numberField("Depth %", "h", 100)}
            {isStorage(selected.type) && numberField("Shelves", "shelves", 20)}
            {isStorage(selected.type) && numberField("Bins / shelf", "bins", 20)}
          </div>
        </div>
      )}

      <p className="text-xs font-medium tabular-nums text-slate-700">
        {layout.elements.filter((e) => isStorage(e.type)).length} storage units •{" "}
        {countLayoutBins(layout)} bins
      </p>
        </>
      )}
    </div>
  );
}
