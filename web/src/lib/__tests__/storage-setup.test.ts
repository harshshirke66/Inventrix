import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_STORAGE, storagePayload, storageProblem } from "../storage-setup";
import { normalizeLayout } from "../warehouse-layout";

describe("Storage setup form", () => {
  it("sends rack counts in manual mode, ignoring fridges that are switched off", () => {
    const payload = storagePayload(DEFAULT_STORAGE);
    assert.equal("layout" in payload, false);
    assert.equal("rackCount" in payload && payload.rackCount, 4);
    assert.equal("fridgeCount" in payload && payload.fridgeCount, 0);
    assert.equal(storageProblem(DEFAULT_STORAGE), null);
    assert.match(storageProblem({ ...DEFAULT_STORAGE, rackCount: "" })!, /at least 1/);
  });

  it("sends only the floor map in map mode and requires storage on it", () => {
    const empty = { ...DEFAULT_STORAGE, mode: "MAP" as const };
    assert.match(storageProblem(empty)!, /rack/);

    const layout = normalizeLayout({ elements: [{ type: "rack", x: 0, y: 0 }] });
    const payload = storagePayload({ ...empty, layout });
    assert.equal("rackCount" in payload, false);
    assert.deepEqual("layout" in payload && payload.layout, layout);
    assert.equal(storageProblem({ ...empty, layout }), null);
  });
});
