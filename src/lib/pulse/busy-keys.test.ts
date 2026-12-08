import test from "node:test";
import assert from "node:assert/strict";
import { busyPlateKeys } from "./busy-keys";

const rows = [
  { key: "hazards:wildfire", count: 222 },
  { key: "hazards:earthquake", count: 105 },
  { key: "conflict:majorWar", count: 9 },
  { key: "news:headline", count: 13 },
];

test("picks out the kinds with too many pins for a small globe", () => {
  assert.deepEqual([...busyPlateKeys(rows)].sort(), ["hazards:earthquake", "hazards:wildfire"]);
});

test("hides nothing when every kind is sparse", () => {
  assert.equal(busyPlateKeys(rows.slice(2)).size, 0);
});

test("never hides everything", () => {
  assert.equal(busyPlateKeys(rows.slice(0, 2)).size, 0);
});
