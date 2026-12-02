import { test } from "node:test";
import assert from "node:assert/strict";
import { getTickerHeadlines, reachesTicker } from "./ticker";
import type { EventsFile } from "./events";
import { readBundledSnapshot } from "./feed";

function feed(titles: string[], over: Record<number, Record<string, unknown>> = {}): EventsFile {
  return {
    generated_at: new Date().toISOString(),
    events: titles.map((title, i) => ({
      id: `e${i}`,
      title,
      summary: title,
      location: "global" as const,
      tone: 0,
      volume: 1,
      score: 1 - i * 0.1,
      sources: [],
      surfaced_at: "2026-06-06T14:00:00Z",
      latest_seen: "2026-06-06T14:00:00Z",
      promoted: false,
      vertical: "news" as const,
      ...(over[i] ?? {}),
    })),
  };
}

test("returns the top-3 event titles in feed order", async () => {
  const read = async () => feed(["First", "Second", "Third", "Fourth"]);
  assert.deepEqual(await getTickerHeadlines(3, read), ["First", "Second", "Third"]);
});

test("respects a custom limit", async () => {
  const read = async () => feed(["A", "B", "C"]);
  assert.deepEqual(await getTickerHeadlines(2, read), ["A", "B"]);
});

test("drops blank titles", async () => {
  const read = async () => feed(["Real", "   ", "Also real"]);
  assert.deepEqual(await getTickerHeadlines(3, read), ["Real", "Also real"]);
});

test("falls back to the bundled radar snapshot when the live feed is empty", async () => {
  const read = async () => feed([]);
  const snapshot = () => feed(["Snapshot one", "Snapshot two"]);
  assert.deepEqual(await getTickerHeadlines(3, read, snapshot), ["Snapshot one", "Snapshot two"]);
});

test("prefers the live feed over the snapshot", async () => {
  const read = async () => feed(["Live"]);
  const snapshot = () => feed(["Snapshot"]);
  assert.deepEqual(await getTickerHeadlines(3, read, snapshot), ["Live"]);
});

test("returns an empty list when the live feed and the snapshot are both empty", async () => {
  const read = async () => feed([]);
  assert.deepEqual(await getTickerHeadlines(3, read, () => feed([])), []);
});

test("the default snapshot fallback carries real radar headlines", async () => {
  // Guards the bundled snapshot itself: an empty or malformed
  // events.snapshot.json would silently blank the production ticker.
  // Pinned to the snapshot's own timestamp: this checks its shape, not its age.
  const read = async () => feed([]);
  const titles = await getTickerHeadlines(3, read, readBundledSnapshot, new Date(readBundledSnapshot().generated_at));
  assert.ok(titles.length > 0);
  for (const t of titles) assert.equal(typeof t, "string");
});

test("a sport story reaches the wire when enough outlets corroborate it", () => {
  // SanSan's rule: a sport story on the news wire is fine IF it is genuinely
  // massive. Corroboration is the measure — several reputable outlets running
  // it — not the raw score, which sport now scores higher on simply because the
  // soft-section penalty no longer applies inside its own radar.
  assert.equal(reachesTicker({ vertical: "sport", volume: 6, authoritative: true }), true);
});

test("a routine sport story stays off the wire", () => {
  assert.equal(reachesTicker({ vertical: "sport", volume: 1, authoritative: false }), false);
  assert.equal(reachesTicker({ vertical: "tech", volume: 2, authoritative: true }), false);
});

test("news needs no corroboration bar — the wire is its home", () => {
  assert.equal(reachesTicker({ vertical: "news", volume: 1, authoritative: false }), true);
});

test("an event from an older snapshot with no vertical is treated as news", () => {
  assert.equal(reachesTicker({ volume: 1, authoritative: false }), true);
});

test("returns nothing when the feed is days old, so stale headlines never run as LIVE", async () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const stale = { ...feed(["Old news"]), generated_at: "2026-08-04T10:46:15Z" };
  assert.deepEqual(await getTickerHeadlines(3, async () => stale, () => stale, now), []);
});

test("falls back to a fresh snapshot when the live feed is absent", async () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const fresh = { ...feed(["Fresh"]), generated_at: "2026-12-02T09:00:00Z" };
  const absent = async () => ({ generated_at: "", events: [] });
  assert.deepEqual(await getTickerHeadlines(3, absent, () => fresh, now), ["Fresh"]);
});
