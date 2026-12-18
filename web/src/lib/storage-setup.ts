import { MAX_AUTO_BINS } from "./onboarding-service";
import { layoutProblem, type WarehouseLayout } from "./warehouse-layout";

/** What the user has chosen for a new warehouse's storage, as typed into the form. */
export interface StorageSetupState {
  mode: "MANUAL" | "MAP";
  rackCount: string;
  shelvesPerRack: string;
  binsPerShelf: string;
  defaultBinCapacity: string;
  hasColdStorage: boolean;
  fridgeCount: string;
  fridgeCapacity: string;
  hasHazmatZone: boolean;
  hasHighValueZone: boolean;
  layout: WarehouseLayout;
}

export const DEFAULT_STORAGE: StorageSetupState = {
  mode: "MANUAL",
  rackCount: "4",
  shelvesPerRack: "4",
  binsPerShelf: "3",
  defaultBinCapacity: "100",
  hasColdStorage: false,
  fridgeCount: "2",
  fridgeCapacity: "50",
  hasHazmatZone: false,
  hasHighValueZone: false,
  layout: { aspect: 1.5, elements: [] },
};

export function manualBinCount(s: StorageSetupState): number {
  const bins = Number(s.rackCount) * Number(s.shelvesPerRack) * Number(s.binsPerShelf);
  return Math.min(MAX_AUTO_BINS, Math.max(0, bins || 0));
}

/** Returns why the setup cannot be provisioned yet, or null when it can. */
export function storageProblem(s: StorageSetupState): string | null {
  if (s.mode === "MAP") return layoutProblem(s.layout);
  const counts = [s.rackCount, s.shelvesPerRack, s.binsPerShelf];
  if (counts.some((n) => !(Number(n) >= 1))) {
    return "Racks, shelves, and bins must each be at least 1.";
  }
  return null;
}

/** The storage part of the body for POST /api/onboarding/warehouse. */
export function storagePayload(s: StorageSetupState) {
  const capacities = {
    defaultBinCapacity: Number(s.defaultBinCapacity),
    fridgeCapacity: Number(s.fridgeCapacity),
  };
  if (s.mode === "MAP") return { ...capacities, layout: s.layout };
  return {
    ...capacities,
    rackCount: Number(s.rackCount),
    shelvesPerRack: Number(s.shelvesPerRack),
    binsPerShelf: Number(s.binsPerShelf),
    hasColdStorage: s.hasColdStorage,
    fridgeCount: s.hasColdStorage ? Number(s.fridgeCount) : 0,
    hasHazmatZone: s.hasHazmatZone,
    hasHighValueZone: s.hasHighValueZone,
  };
}
