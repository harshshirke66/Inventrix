export interface WarehouseOnboardingConfig {
  warehouseCode: string;
  warehouseName: string;
  address?: string;
  areaSqFt?: number;
  rackCount: number;
  shelvesPerRack: number;
  binsPerShelf: number;
  defaultBinCapacity: number;
  hasColdStorage: boolean;
  fridgeCount: number;
  fridgeCapacity: number;
  hasHazmatZone: boolean;
  hasHighValueZone: boolean;
}

export interface GeneratedBinSpec {
  zoneKey: "STD" | "COLD";
  code: string;
  rack: string;
  shelf: string;
  bin: string;
  capacity: number;
}

export const MAX_AUTO_BINS = 500;

export function buildOnboardingBins(config: WarehouseOnboardingConfig): {
  bins: GeneratedBinSpec[];
  truncated: boolean;
} {
  const bins: GeneratedBinSpec[] = [];
  let truncated = false;

  for (let r = 1; r <= config.rackCount; r++) {
    for (let s = 1; s <= config.shelvesPerRack; s++) {
      for (let b = 1; b <= config.binsPerShelf; b++) {
        if (bins.length >= MAX_AUTO_BINS) {
          truncated = true;
          break;
        }
        const rack = `R${r}`;
        const shelf = `S${s}`;
        const bin = `B${b}`;
        bins.push({
          zoneKey: "STD",
          code: `STD-${rack}-${shelf}-${bin}`,
          rack,
          shelf,
          bin,
          capacity: config.defaultBinCapacity,
        });
      }
      if (truncated) break;
    }
    if (truncated) break;
  }

  if (config.hasColdStorage && config.fridgeCount > 0) {
    for (let f = 1; f <= config.fridgeCount; f++) {
      if (bins.length >= MAX_AUTO_BINS) {
        truncated = true;
        break;
      }
      const rack = `FRIDGE-${f}`;
      bins.push({
        zoneKey: "COLD",
        code: `COLD-${rack}-S1-B1`,
        rack,
        shelf: "S1",
        bin: "B1",
        capacity: config.fridgeCapacity,
      });
    }
  }

  return { bins, truncated };
}
