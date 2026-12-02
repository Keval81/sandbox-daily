import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLayers, distanceKm } from "./merge";
import type { LayerEvent } from "./types";

const quake = (over: Partial<LayerEvent>): LayerEvent => ({
  id: "eonet:EONET_1", layer: "hazards", category: "earthquake",
  title: "M 6.1 - Banda Sea", lat: -6.7, lon: 132.4,
  date: "2026-07-30T10:00:00.000Z", severity: 0.9, source: "EONET", ...over,
});

test("measures great-circle distance to within a kilometre", () => {
  // London to Paris is ~344 km.
  const d = distanceKm(51.5074, -0.1278, 48.8566, 2.3522);
  assert.ok(d > 335 && d < 350, `expected ~344 km, got ${d}`);
});

test("returns zero distance for the same point", () => {
  assert.equal(Math.round(distanceKm(10, 20, 10, 20)), 0);
});

test("collapses the same quake reported by both sources", () => {
  const merged = mergeLayers([
    [quake({})],
    [quake({ id: "usgs:us7000t3g4", source: "USGS", magnitude: "6.1 M", lat: -6.72, lon: 132.43 })],
  ]);
  assert.equal(merged.length, 1);
});

test("keeps the USGS record, because it carries a precise magnitude", () => {
  const merged = mergeLayers([
    [quake({})],
    [quake({ id: "usgs:us7000t3g4", source: "USGS", magnitude: "6.1 M", lat: -6.72, lon: 132.43 })],
  ]);
  assert.equal(merged[0].source, "USGS");
  assert.equal(merged[0].magnitude, "6.1 M");
});

test("keeps two quakes from the same source 10 km and 30 min apart", () => {
  // A mainshock and its aftershock are distinct events; only a second SOURCE
  // reporting the same quake is a duplicate.
  const merged = mergeLayers([[
    quake({ id: "usgs:main", source: "USGS", severity: 0.95, magnitude: "7.4 M" }),
    quake({
      id: "usgs:after", source: "USGS", severity: 0.6, magnitude: "5.1 M",
      lat: -6.79, date: "2026-07-30T10:30:00.000Z",
    }),
  ]]);
  assert.deepEqual(merged.map((e) => e.id).sort(), ["usgs:after", "usgs:main"]);
});

test("collapses a USGS and a GDACS quake 10 km and 30 min apart into one", () => {
  const merged = mergeLayers([
    [quake({ id: "usgs:a", source: "USGS", severity: 0.8 })],
    [quake({ id: "gdacs:b", source: "GDACS", severity: 0.8, lat: -6.79, date: "2026-07-30T10:30:00.000Z" })],
  ]);
  assert.equal(merged.length, 1);
});

test("keeps the higher-severity record of a cross-source pair, whichever is listed first", () => {
  const usgsLow = quake({ id: "usgs:a", source: "USGS", severity: 0.6 });
  const gdacsHigh = quake({ id: "gdacs:b", source: "GDACS", severity: 0.9, lat: -6.75 });
  assert.equal(mergeLayers([[usgsLow], [gdacsHigh]])[0].id, "gdacs:b");
  assert.equal(mergeLayers([[gdacsHigh], [usgsLow]])[0].id, "gdacs:b");
});

test("keeps two events of different categories at the same spot and time", () => {
  const merged = mergeLayers([
    [quake({})],
    [quake({ id: "usgs:x", category: "volcano", source: "USGS" })],
  ]);
  assert.equal(merged.length, 2);
});

test("keeps two events further apart than the distance threshold", () => {
  // ~600 km of longitude at this latitude — well outside 50 km.
  const merged = mergeLayers([
    [quake({})],
    [quake({ id: "usgs:x", source: "USGS", lon: 138.4 })],
  ]);
  assert.equal(merged.length, 2);
});

test("keeps two events further apart than the time threshold", () => {
  const merged = mergeLayers([
    [quake({})],
    [quake({ id: "usgs:x", source: "USGS", date: "2026-07-30T18:00:00.000Z" })],
  ]);
  assert.equal(merged.length, 2);
});

test("returns everything untouched when there is nothing to collapse", () => {
  const merged = mergeLayers([[quake({}), quake({ id: "eonet:2", lat: 40, lon: -3 })]]);
  assert.equal(merged.length, 2);
});

test("sorts the merged output newest first", () => {
  const merged = mergeLayers([[
    quake({ id: "a", date: "2026-07-28T00:00:00.000Z", lat: 10, lon: 10 }),
    quake({ id: "b", date: "2026-07-30T00:00:00.000Z", lat: 40, lon: 40 }),
  ]]);
  assert.equal(merged[0].id, "b");
});

test("handles an empty input", () => {
  assert.deepEqual(mergeLayers([]), []);
  assert.deepEqual(mergeLayers([[], []]), []);
});

test("an EONET/GDACS collision keeps the first-listed record — preferred() has no tiebreaker but USGS", () => {
  // Pre-GDACS this branch of preferred() ("keep a") was structurally
  // unreachable: EONET-vs-USGS was the only collision and USGS always won.
  // hazards.ts merges [eonet, usgs, gdacs] in that order — pin that the
  // first-listed group wins a collision neither side has a rule for, so a
  // reorder there would fail loudly instead of silently flipping the winner.
  const merged = mergeLayers([
    [quake({ category: "wildfire", source: "EONET" })],
    [],
    [quake({ id: "gdacs:1029628", category: "wildfire", source: "GDACS" })],
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].source, "EONET");
});
