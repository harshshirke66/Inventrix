import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { splitIntoBoxes } from "../box-service";

describe("Stock boxes", () => {
  it("fills whole packets and puts the remainder in the last", () => {
    assert.deepEqual(splitIntoBoxes(2000, 500), [500, 500, 500, 500]);
    assert.deepEqual(splitIntoBoxes(130, 50), [50, 50, 30]);
    assert.deepEqual(splitIntoBoxes(3, 1), [1, 1, 1]);
    assert.deepEqual(splitIntoBoxes(20, 50), [20]);
  });
});
