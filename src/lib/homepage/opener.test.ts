import { test } from "node:test";
import assert from "node:assert/strict";
import { OPENER, flickDelays, sceneScale } from "./opener";

test("the whole opener runs two seconds or less", () => {
  assert.ok(OPENER.totalMs <= 2000, `opener runs ${OPENER.totalMs}ms`);
});

test("the settle finishes before the opener is cleared away", () => {
  assert.ok(OPENER.settleAtMs + OPENER.settleMs <= OPENER.totalMs);
});

test("the masthead scene arrives only after the last illustration has flicked past", () => {
  const delays = flickDelays(12);
  assert.ok(delays[delays.length - 1] < OPENER.sceneAtMs);
});

test("illustrations flick past in order, evenly spaced", () => {
  const delays = flickDelays(4);
  assert.equal(delays.length, 4);
  const gaps = delays.slice(1).map((d, i) => d - delays[i]);
  assert.ok(gaps.every((g) => g === gaps[0] && g > 0));
});

test("never shows an illustration for less than one screen refresh at 30fps", () => {
  const delays = flickDelays(40);
  assert.ok(delays.length < 40);
  assert.ok(delays[1] - delays[0] >= 34);
});

test("flicks nothing when there are no illustrations", () => {
  assert.deepEqual(flickDelays(0), []);
});

test("the scene starts big enough to cover a tall phone screen", () => {
  const scale = sceneScale({ width: 390, height: 280 }, { width: 390, height: 844 });
  assert.ok(280 * scale >= 844);
});

test("the scene starts big enough to cover a wide desktop screen", () => {
  const scale = sceneScale({ width: 1200, height: 400 }, { width: 1440, height: 900 });
  assert.ok(1200 * scale >= 1440 && 400 * scale >= 900);
});

test("the scene never starts smaller than its resting size", () => {
  assert.equal(sceneScale({ width: 1440, height: 900 }, { width: 1440, height: 600 }), 1);
});

test("the stylesheet runs on the same clock as the component", async () => {
  const { readFile } = await import("node:fs/promises");
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const ms = (name: string): number => Number(css.match(new RegExp(`--opener-${name}: (\\d+)ms`))?.[1]);
  assert.equal(ms("scene-at"), OPENER.sceneAtMs);
  assert.equal(ms("settle-at"), OPENER.settleAtMs);
  assert.equal(ms("settle"), OPENER.settleMs);
});
