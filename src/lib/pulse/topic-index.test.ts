import { test } from "node:test";
import assert from "node:assert/strict";
import { topicIndex } from "./topic-index";
import type { CategoryMeta, LayerEvent } from "./types";

const HAZARDS: Record<string, CategoryMeta> = {
  earthquake: { label: "Earthquake", color: "#fff", weight: 1.15 },
  wildfire: { label: "Fires & heat", color: "#fff", weight: 1 },
};
const CONFLICT: Record<string, CategoryMeta> = {
  majorWar: { label: "Major war", color: "#fff", weight: 1 },
  war: { label: "War", color: "#fff", weight: 0.75 },
};
const LAYERS = [
  { id: "hazards", categories: HAZARDS },
  { id: "news", categories: { headline: { label: "Headline", color: "#fff", weight: 0.9 } } },
  { id: "conflict", categories: CONFLICT },
];
const ev = (n: number, category: string, severity: number, layer = "hazards"): LayerEvent => ({
  id: `e${n}`, layer, category, title: `Event ${n}`, lat: 0, lon: 0,
  date: "2026-12-08T00:00:00.000Z", severity, source: "USGS",
});
const EVENTS = [
  ...Array.from({ length: 12 }, (_, i) => ev(i, "earthquake", 0.95)),
  ...Array.from({ length: 12 }, (_, i) => ev(100 + i, "wildfire", 0.2)),
  ...Array.from({ length: 9 }, (_, i) => ev(200 + i, "majorWar", 0.9, "conflict")),
  ...Array.from({ length: 12 }, (_, i) => ev(300 + i, "war", 0.7, "conflict")),
];

test("no filter means no topic score: the caller keeps the overall one", () => {
  assert.equal(topicIndex(EVENTS, LAYERS, new Set()), null);
});

test("one topic filtered scores that topic alone and names it", () => {
  const quakes = topicIndex(EVENTS, LAYERS, new Set(["hazards:earthquake"]));
  const fires = topicIndex(EVENTS, LAYERS, new Set(["hazards:wildfire"]));
  assert.equal(quakes?.topic, "Earthquake");
  assert.equal(fires?.topic, "Fires & heat");
  assert.ok(quakes && fires && quakes.index && fires.index);
  assert.ok(quakes.index.score > fires.index.score + 30, `${quakes.index.score} vs ${fires.index.score}`);
});

test("several topics filtered are scored together", () => {
  const both = topicIndex(EVENTS, LAYERS, new Set(["hazards:earthquake", "hazards:wildfire"]));
  assert.equal(both?.topic, "2 topics");
});

test("a filter holding nothing any layer scores has no score, not a zero", () => {
  assert.deepEqual(topicIndex(EVENTS, LAYERS, new Set(["news:headline"])), { index: null, topic: null });
});

test("wars filtered alone get the conflict score, on its own wording", () => {
  const major = topicIndex(EVENTS, LAYERS, new Set(["conflict:majorWar"]));
  const all = topicIndex(EVENTS, LAYERS, new Set(["conflict:majorWar", "conflict:war"]));
  assert.equal(major?.topic, "Major war");
  assert.equal(all?.topic, "Active wars");
  assert.ok(major?.index && all?.index && all.index.score > major.index.score);
  assert.ok(all.index.label);
});

test("a filter across hazards and wars averages the two readings", () => {
  const quakes = topicIndex(EVENTS, LAYERS, new Set(["hazards:earthquake"]));
  const wars = topicIndex(EVENTS, LAYERS, new Set(["conflict:majorWar"]));
  const mixed = topicIndex(EVENTS, LAYERS, new Set(["hazards:earthquake", "conflict:majorWar"]));
  assert.equal(mixed?.topic, "2 topics");
  assert.equal(mixed?.index?.score, Math.round(((quakes?.index?.score ?? 0) + (wars?.index?.score ?? 0)) / 2));
});
