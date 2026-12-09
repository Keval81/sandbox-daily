import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createMarketsReader,
  formatChange,
  formatPrice,
  parseYahooChart,
  INSTRUMENTS,
  MARKETS_REVALIDATE_SECONDS,
  MARKETS_MAX_STALE_SECONDS,
  MARKETS_PAGE_REVALIDATE_SECONDS,
  LIVE_FETCH,
  PAGE_FETCH,
} from "./quotes";

const chart = (price: unknown, previous: unknown) => ({
  chart: { result: [{ meta: { regularMarketPrice: price, chartPreviousClose: previous } }] },
});
const jsonResponse = (body: unknown, ok = true): Response => ({ ok, json: async () => body }) as Response;
const okFetch = (async () => jsonResponse(chart(110, 100))) as typeof fetch;
const deadFetch = (async () => {
  throw new Error("upstream down");
}) as typeof fetch;

test("parses price and the day's percentage change from a Yahoo chart payload", () => {
  assert.deepEqual(parseYahooChart(chart(7222.54, 7297.07)), {
    price: 7222.54,
    changePct: ((7222.54 - 7297.07) / 7297.07) * 100,
  });
});

test("returns null for a payload with no usable price or previous close", () => {
  assert.equal(parseYahooChart(chart("n/a", 100)), null);
  assert.equal(parseYahooChart(chart(100, 0)), null);
  assert.equal(parseYahooChart({ chart: { result: null } }), null);
  assert.equal(parseYahooChart(null), null);
});

test("formats prices with thousands separators and the instrument's own precision", () => {
  assert.equal(formatPrice(7222.54, { decimals: 2 }), "7,222.54");
  assert.equal(formatPrice(47953.96, { decimals: 0, prefix: "$" }), "$47,954");
  assert.equal(formatPrice(1.2993, { decimals: 4 }), "1.2993");
  assert.equal(formatPrice(5.004, { decimals: 2, suffix: "%" }), "5.00%");
});

test("formats the change with an explicit sign", () => {
  assert.equal(formatChange(1.234), "+1.23%");
  assert.equal(formatChange(-0.5), "-0.50%");
  assert.equal(formatChange(0), "0.00%");
});

test("returns one quote per instrument, in the listed order", async () => {
  const quotes = await createMarketsReader(okFetch, () => 0)();
  assert.deepEqual(quotes.map((q) => q.label), INSTRUMENTS.map((i) => i.label));
  assert.equal(quotes[0].changePct, 10);
});

test("an instrument whose request fails is dropped, the rest still show", async () => {
  const flaky = (async (url: Parameters<typeof fetch>[0]) => {
    if (String(url).includes(encodeURIComponent(INSTRUMENTS[0].symbol))) throw new Error("boom");
    return jsonResponse(chart(110, 100));
  }) as typeof fetch;
  const quotes = await createMarketsReader(flaky, () => 0)();
  assert.equal(quotes.length, INSTRUMENTS.length - 1);
});

test("reuses the cached quotes inside the revalidate window", async () => {
  let calls = 0;
  const counting = (async () => {
    calls += 1;
    return jsonResponse(chart(110, 100));
  }) as typeof fetch;
  let nowMs = 0;
  const reader = createMarketsReader(counting, () => nowMs);
  await reader();
  nowMs = (MARKETS_REVALIDATE_SECONDS - 1) * 1000;
  await reader();
  assert.equal(calls, INSTRUMENTS.length);
});

test("serves the last good quotes through an outage, then nothing once they are too old", async () => {
  let impl: typeof fetch = okFetch;
  let nowMs = 0;
  const reader = createMarketsReader(((...a: Parameters<typeof fetch>) => impl(...a)) as typeof fetch, () => nowMs);
  await reader();
  impl = deadFetch;
  nowMs = (MARKETS_REVALIDATE_SECONDS + 1) * 1000;
  assert.equal((await reader()).length, INSTRUMENTS.length);
  nowMs = (MARKETS_MAX_STALE_SECONDS + 1) * 1000;
  assert.deepEqual(await reader(), []);
});

const recordingFetch = (seen: RequestInit[]): typeof fetch =>
  (async (_url: unknown, init?: RequestInit) => {
    seen.push(init ?? {});
    return jsonResponse(chart(110, 100));
  }) as typeof fetch;

test("the page reader's requests are cacheable, so a prerendered page can regenerate", async () => {
  const seen: RequestInit[] = [];
  await createMarketsReader(recordingFetch(seen), () => 0, PAGE_FETCH)();
  assert.equal(seen.length, INSTRUMENTS.length);
  for (const init of seen) {
    assert.notEqual(init.cache, "no-store");
    assert.deepEqual((init as { next?: unknown }).next, { revalidate: MARKETS_PAGE_REVALIDATE_SECONDS });
  }
});

test("the live reader's requests skip the cache", async () => {
  const seen: RequestInit[] = [];
  await createMarketsReader(recordingFetch(seen), () => 0, LIVE_FETCH)();
  for (const init of seen) assert.equal(init.cache, "no-store");
});

test("a reader built without a caching choice gets the page-safe one", async () => {
  const seen: RequestInit[] = [];
  await createMarketsReader(recordingFetch(seen), () => 0)();
  for (const init of seen) assert.notEqual(init.cache, "no-store");
});
