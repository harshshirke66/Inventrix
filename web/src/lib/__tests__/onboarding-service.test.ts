import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildOnboardingBins, MAX_AUTO_BINS } from "../onboarding-service";

describe("Warehouse Onboarding Topology Builder", () => {
  it("generates standard rack/shelf/bin locations plus fridge bins", () => {
    const { bins, truncated } = buildOnboardingBins({
      warehouseCode: "WH-01",
      warehouseName: "Central Hub",
      rackCount: 2,
      shelvesPerRack: 2,
      binsPerShelf: 2,
      defaultBinCapacity: 100,
      hasColdStorage: true,
      fridgeCount: 2,
      fridgeCapacity: 40,
      hasHazmatZone: false,
      hasHighValueZone: false,
    });

    assert.equal(truncated, false);
    assert.equal(bins.length, 10); // 2*2*2 = 8 standard + 2 fridges
    assert.equal(bins[0]?.code, "STD-R1-S1-B1");
    assert.equal(bins[8]?.zoneKey, "COLD");
    assert.equal(bins[8]?.code, "COLD-FRIDGE-1-S1-B1");
  });

  it("caps auto-generated bins at MAX_AUTO_BINS", () => {
    const { bins, truncated } = buildOnboardingBins({
      warehouseCode: "WH-LG",
      warehouseName: "Mega Hub",
      rackCount: 20,
      shelvesPerRack: 10,
      binsPerShelf: 10,
      defaultBinCapacity: 100,
      hasColdStorage: false,
      fridgeCount: 0,
      fridgeCapacity: 50,
      hasHazmatZone: false,
      hasHighValueZone: false,
    });

    assert.equal(truncated, true);
    assert.equal(bins.length, MAX_AUTO_BINS);
  });
});
