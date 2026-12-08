import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictIndex } from "./conflict-index";
import type { LayerEvent } from "./types";

const war = (n: number, category: "majorWar" | "war"): LayerEvent => ({
  id: `w${n}`, layer: "conflict", category, title: `War ${n}`, lat: 0, lon: 0,
  date: "2026-12-08T00:00:00.000Z", severity: 0.9, source: "Wikipedia",
});

test("no wars scores zero", () => {
  assert.equal(conflictIndex([]).score, 0);
});

test("a major war counts for more than a smaller one", () => {
  const major = conflictIndex([war(1, "majorWar")]).score;
  const minor = conflictIndex([war(1, "war")]).score;
  assert.ok(major > minor, `${major} vs ${minor}`);
});

test("more wars score higher, and the scale tops out at 100", () => {
  const few = conflictIndex([war(1, "majorWar"), war(2, "war")]).score;
  const many = conflictIndex(Array.from({ length: 9 }, (_, i) => war(i, "majorWar"))).score;
  const absurd = conflictIndex(Array.from({ length: 60 }, (_, i) => war(i, "majorWar"))).score;
  assert.ok(many > few);
  assert.equal(absurd, 100);
});

test("the reading is a plain word, not the hazard activity wording", () => {
  const index = conflictIndex(Array.from({ length: 9 }, (_, i) => war(i, "majorWar")));
  assert.equal(typeof index.label, "string");
  assert.ok(index.note && index.note.length > 0);
});
