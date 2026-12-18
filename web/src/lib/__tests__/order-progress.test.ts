import assert from "node:assert/strict";
import { test } from "node:test";
import { daysLate, dispatchProgress, isCallingHour } from "../order-progress";
import { getRolePermissions, STAFF_ROLES } from "../rbac";

test("dispatch progress adds up every line", () => {
  const line = (quantity: number, dispatchedQty: number) => ({ quantity, dispatchedQty });
  assert.equal(dispatchProgress([line(10, 0), line(5, 0)]).label, "Not dispatched");
  assert.equal(dispatchProgress([line(10, 10), line(5, 0)]).label, "Partly dispatched");
  assert.deepEqual(dispatchProgress([line(10, 10), line(5, 5)]), {
    ordered: 15,
    dispatched: 15,
    label: "Fully dispatched",
  });
});

test("a vendor can reach their own orders and nothing else, and is never a staff role", () => {
  assert.deepEqual(getRolePermissions("VENDOR"), ["vendor:orders"]);
  assert.ok(!(STAFF_ROLES as readonly string[]).includes("VENDOR"));
});

test("an order is late once today or the promised date passes the deadline", () => {
  const today = new Date("2026-12-18T12:00:00Z");
  const order = (deadlineAt: string | null, expectedAt: string | null, status = "SENT") => ({
    status,
    deadlineAt,
    expectedAt,
  });
  assert.equal(daysLate(order(null, null), today), 0);
  assert.equal(daysLate(order("2026-12-18", null), today), 0);
  assert.equal(daysLate(order("2026-12-16", null), today), 2);
  assert.equal(daysLate(order("2026-12-20", "2026-12-23"), today), 3);
  assert.equal(daysLate(order("2026-12-16", "2026-12-15"), today), 2);
  assert.equal(daysLate(order("2026-12-16", null, "RECEIVED"), today), 0);
});

test("automatic calls keep to Indian working hours", () => {
  const at = (utc: string) => isCallingHour(new Date(`2026-12-19T${utc}:00Z`));
  assert.equal(at("04:29"), false);
  assert.equal(at("04:30"), true);
  assert.equal(at("12:29"), true);
  assert.equal(at("12:30"), false);
});
