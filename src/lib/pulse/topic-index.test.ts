import { test } from "node:test";
import assert from "node:assert/strict";
import { topicIndex } from "./topic-index";
import type { CategoryMeta, LayerEvent } from "./types";

const CATEGORIES: Record<string, CategoryMeta> = {
  earthquake: { label: "Earthquake", color: "#fff", weight: 1.15 },
  wildfire: { label: "Fires & heat", color: "#fff", weight: 1 },
};
const ev = (n: number, category: string, severity: number, layer = "hazards"): LayerEvent => ({
  id: `e${n}`, layer, category, title: `Event ${n}`, lat: 0, lon: 0,
  date: "2026-12-08T00:00:00.000Z", severity, source: "USGS",
});
const EVENTS = [
  ...Array.from({ length: 12 }, (_, i) => ev(i, "earthquake", 0.95)),
  ...Array.from({ length: 12 }, (_, i) => ev(100 + i, "wildfire", 0.2)),
];

test("no filter means no topic score: the caller keeps the overall one", () => {
  assert.equal(topicIndex(EVENTS, "hazards", CATEGORIES, new Set()), null);
});

test("one topic filtered scores that topic alone and names it", () => {
  const quakes = topicIndex(EVENTS, "hazards", CATEGORIES, new Set(["hazards:earthquake"]));
  const fires = topicIndex(EVENTS, "hazards", CATEGORIES, new Set(["hazards:wildfire"]));
  assert.equal(quakes?.topic, "Earthquake");
  assert.equal(fires?.topic, "Fires & heat");
  assert.ok(quakes && fires && quakes.index && fires.index);
  assert.ok(quakes.index.score > fires.index.score + 30, `${quakes.index.score} vs ${fires.index.score}`);
});

test("several topics filtered are scored together", () => {
  const both = topicIndex(EVENTS, "hazards", CATEGORIES, new Set(["hazards:earthquake", "hazards:wildfire"]));
  assert.equal(both?.topic, "2 topics");
});

test("a filter holding nothing this layer scores has no score, not a zero", () => {
  const other = topicIndex(EVENTS, "hazards", CATEGORIES, new Set(["news:headline"]));
  assert.deepEqual(other, { index: null, topic: null });
});
