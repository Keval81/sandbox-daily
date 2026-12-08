import { test } from "node:test";
import assert from "node:assert/strict";
import { createConflictLayer, WARS_FRESH_DAYS } from "./conflict";
import { ACTIVE_WARS, WARS_REVIEWED, type ActiveWar } from "./wars.data";

const WAR: ActiveWar = {
  id: "ukraine", name: "Russo-Ukrainian war", tier: "major", since: 2022,
  lat: 48, lon: 37.8, deaths: 53367,
};
const REVIEWED = "2026-12-08";
const DAY = 86_400_000;
const at = (days: number) => () => Date.parse(`${REVIEWED}T00:00:00Z`) + days * DAY;

test("each war becomes one pinned event in its tier's category", async () => {
  const minor: ActiveWar = { ...WAR, id: "haiti", name: "Haitian conflict", tier: "minor", deaths: 3252 };
  const { events, unplottable } = await createConflictLayer([WAR, minor], REVIEWED, at(1)).fetch();
  assert.equal(unplottable, 0);
  assert.deepEqual(events.map((e) => [e.id, e.layer, e.category]), [
    ["war:ukraine", "conflict", "majorWar"],
    ["war:haiti", "conflict", "war"],
  ]);
  assert.equal(events[0].since, "2022");
  assert.equal(events[0].source, "Wikipedia");
  assert.match(events[0].magnitude ?? "", /53,367/);
});

test("a deadlier war carries a higher severity, and it is a measured reading", async () => {
  const minor: ActiveWar = { ...WAR, id: "haiti", tier: "minor", deaths: 3252 };
  const { events } = await createConflictLayer([WAR, minor], REVIEWED, at(1)).fetch();
  assert.ok(events[0].severity > events[1].severity);
  assert.ok(events[0].severity <= 1);
  assert.equal(events[0].severityFrom, "magnitude");
});

test("a list nobody has reviewed in time reports dead instead of showing old wars as current", async () => {
  const fresh = await createConflictLayer([WAR], REVIEWED, at(WARS_FRESH_DAYS - 1)).fetch();
  const stale = await createConflictLayer([WAR], REVIEWED, at(WARS_FRESH_DAYS + 1)).fetch();
  assert.equal(fresh.sources[0].live, true);
  assert.equal(stale.sources[0].live, false);
  assert.equal(stale.events.length, 0);
});

test("the shipped list is well formed", () => {
  assert.match(WARS_REVIEWED, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(ACTIVE_WARS.length >= 10);
  assert.equal(new Set(ACTIVE_WARS.map((w) => w.id)).size, ACTIVE_WARS.length);
  for (const w of ACTIVE_WARS) {
    assert.ok(Math.abs(w.lat) <= 90 && Math.abs(w.lon) <= 180, w.id);
    assert.ok(w.deaths > 0 && w.since > 1900, w.id);
    assert.equal(w.tier === "major", w.deaths >= 10_000, `${w.id} tier does not match its deaths`);
  }
});
