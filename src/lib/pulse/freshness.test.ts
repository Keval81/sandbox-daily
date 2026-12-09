import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deadSourceLabels, everySourceDead, feedsDown, freshnessOf, visibleLayers, emptySnapshotMessage, STALE_AFTER_MS,
} from "./freshness";
import type { PulseLayerSummary, PulseSnapshot } from "./types";

const GENERATED = "2026-07-30T12:00:00.000Z";
const SEEDED = Date.parse(GENERATED);   // what `now` is on the first render

const layer = (over: Partial<PulseLayerSummary> = {}): PulseLayerSummary => ({
  id: "hazards",
  label: "Natural hazards",
  categories: {},
  categoryOrder: [],
  sources: [
    { id: "eonet", label: "EONET", live: true },
    { id: "usgs", label: "USGS", live: true },
  ],
  live: true,
  index: null,
  ...over,
});

const snapshot = (layers: PulseLayerSummary[], stale = false): PulseSnapshot => ({
  generatedAt: GENERATED,
  stale,
  events: [],
  unplottable: 0,
  layers,
});

test("names each dead feed, not the layer that wraps them", () => {
  const partial = layer({
    sources: [
      { id: "eonet", label: "EONET", live: false },
      { id: "usgs", label: "USGS", live: true },
    ],
    live: true,
  });
  assert.deepEqual(deadSourceLabels([partial]), ["EONET"]);
});

test("falls back to the layer's own label when it reported no sources at all", () => {
  assert.deepEqual(deadSourceLabels([layer({ sources: [], live: false })]), ["Natural hazards"]);
});

const news = (over: Partial<PulseLayerSummary> = {}): PulseLayerSummary =>
  layer({
    id: "news", label: "News radar",
    sources: [{ id: "radar", label: "Radar", live: false }],
    live: false, hideWhenDead: true, ...over,
  });

test("a dead hide-when-dead layer is neither shown nor named as unavailable", () => {
  const layers = [layer(), news()];
  assert.deepEqual(visibleLayers(layers).map((l) => l.id), ["hazards"]);
  assert.deepEqual(deadSourceLabels(layers), []);
});

test("a live hide-when-dead layer is shown as before", () => {
  const live = news({ sources: [{ id: "radar", label: "Radar", live: true }], live: true });
  assert.deepEqual(visibleLayers([layer(), live]).map((l) => l.id), ["hazards", "news"]);
});

test("a dead layer that is not hide-when-dead stays visible and named", () => {
  const dead = layer({ sources: [], live: false });
  assert.deepEqual(visibleLayers([dead]).map((l) => l.id), ["hazards"]);
  assert.deepEqual(deadSourceLabels([dead]), ["Natural hazards"]);
});

test("an empty snapshot over live feeds says nothing was reported", () => {
  assert.equal(emptySnapshotMessage([layer()]), "No events reported in the last seven days.");
});

test("an empty snapshot is not called quiet when one feed is still up", () => {
  const partial = layer({
    sources: [
      { id: "eonet", label: "EONET", live: false },
      { id: "usgs", label: "USGS", live: true },
    ],
  });
  assert.equal(emptySnapshotMessage([partial]), "No events reported in the last seven days.");
});

test("an empty snapshot over dead feeds says the feeds are unavailable", () => {
  const dead = layer({
    sources: [{ id: "eonet", label: "EONET", live: false }],
    live: false,
  });
  assert.equal(emptySnapshotMessage([dead]), "Data feeds are unavailable right now.");
  assert.equal(emptySnapshotMessage([dead, news()]), "Data feeds are unavailable right now.");
});

test("names nothing when every feed answered", () => {
  assert.deepEqual(deadSourceLabels([layer()]), []);
});

test("an empty registry is not an outage", () => {
  assert.equal(everySourceDead([]), false);
});

test("a live snapshot reads Live at the moment it is rendered", () => {
  assert.deepEqual(freshnessOf(snapshot([layer()]), SEEDED), { label: "Live", live: true });
});

test("a snapshot served from the last-good cache reads Snapshot", () => {
  assert.deepEqual(
    freshnessOf(snapshot([layer()], true), SEEDED),
    { label: "Snapshot", live: false }
  );
});

test("a total outage reads Snapshot even when freshly assembled", () => {
  const dead = layer({
    sources: [
      { id: "eonet", label: "EONET", live: false },
      { id: "usgs", label: "USGS", live: false },
    ],
    live: false,
  });
  assert.equal(everySourceDead([dead]), true);
  assert.deepEqual(freshnessOf(snapshot([dead]), SEEDED), { label: "Snapshot", live: false });
});

test("Live ages out of Live once the snapshot outlives two refresh windows", () => {
  const snap = snapshot([layer()]);
  // A tab left open: nothing refetches, only the client's 60s tick moves `now`.
  assert.equal(freshnessOf(snap, SEEDED + STALE_AFTER_MS).label, "Live");
  assert.equal(freshnessOf(snap, SEEDED + STALE_AFTER_MS + 1).label, "Snapshot");
  assert.equal(freshnessOf(snap, SEEDED + 9 * 60 * 60 * 1000).live, false);
});

test("is hydration-safe: age is zero when now is seeded from generatedAt", () => {
  // The server render and the first client render both pass exactly this value.
  assert.deepEqual(freshnessOf(snapshot([layer()]), SEEDED), { label: "Live", live: true });
});

test("an unparseable generatedAt does not age a snapshot into Snapshot", () => {
  const broken = { ...snapshot([layer()]), generatedAt: "not a date" };
  assert.equal(freshnessOf(broken, SEEDED).label, "Live");
});

test("pins keep their colours when the snapshot is only old", () => {
  const s = snapshot([layer()]);
  assert.equal(freshnessOf(s, SEEDED + STALE_AFTER_MS + 1).live, false);
  assert.equal(feedsDown(s), false);
});

test("pins go grey when the snapshot came from the last-good cache", () => {
  assert.equal(feedsDown(snapshot([layer()], true)), true);
});

test("pins go grey when every feed is down", () => {
  const dead = layer({ live: false, sources: [{ id: "eonet", label: "EONET", live: false }] });
  assert.equal(feedsDown(snapshot([dead])), true);
});
