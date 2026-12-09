import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { OPENER, OPENER_BODY_SCRIPT, OPENER_HEAD_SCRIPT, SCENE, flickDelays, sceneHeight, sceneScale } from "./opener";

const stylesheet = (): Promise<string> => readFile(new URL("../../app/globals.css", import.meta.url), "utf8");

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

test("drops illustrations rather than flashing any for under 60ms", () => {
  const delays = flickDelays(40);
  assert.ok(delays.length < 40);
  assert.ok(delays[1] - delays[0] >= 60);
});

test("flicks nothing when there are no illustrations", () => {
  assert.deepEqual(flickDelays(0), []);
});

test("the scene starts big enough to cover a tall phone screen", () => {
  const screen = { width: 390, height: 844 };
  assert.ok(sceneHeight(screen.width) * sceneScale(screen) >= screen.height);
});

test("the scene never starts smaller than its resting size", () => {
  assert.equal(sceneScale({ width: 1440, height: 300 }), 1);
});

test("the stylesheet runs on the same clock as the component", async () => {
  const css = await stylesheet();
  const ms = (name: string): number => Number(css.match(new RegExp(`--opener-${name}: (\\d+)ms`))?.[1]);
  assert.equal(ms("scene-at"), OPENER.sceneAtMs);
  assert.equal(ms("settle-at"), OPENER.settleAtMs);
  assert.equal(ms("settle"), OPENER.settleMs);
});

test("the stylesheet sizes the scene exactly as the scale sum assumes", async () => {
  const css = await stylesheet();
  const { art, sky } = SCENE;
  assert.ok(css.includes(`--scene-art-h: clamp(${art.minPx}px, ${art.vw}vw, ${art.maxPx}px);`));
  assert.ok(css.includes(`--scene-sky-h: clamp(${sky.minPx}px, ${sky.vw}vw, ${sky.maxPx}px);`));
});

const runHeadScript = (width: number, height: number): number => {
  let scale = "";
  const document = { documentElement: { style: { setProperty: (_: string, v: string) => (scale = v) } } };
  new Function("window", "document", OPENER_HEAD_SCRIPT)({ innerWidth: width, innerHeight: height }, document);
  return Number(scale);
};

test("the pre-paint script works out the same scale as the tested sum", () => {
  for (const [width, height] of [[375, 812], [1024, 768], [1440, 900], [2560, 1300]]) {
    assert.equal(runHeadScript(width, height), sceneScale({ width, height }));
  }
});

interface FakePage {
  dataset: Record<string, string>;
  timers: { fn: () => void; ms: number }[];
  listeners: Record<string, () => void>;
  decoded: () => void;
}

const runBodyScript = (dataset: Record<string, string> = {}): FakePage => {
  const page: FakePage = { dataset, timers: [], listeners: {}, decoded: () => undefined };
  const img = { decode: () => new Promise<void>((resolve) => (page.decoded = resolve)) };
  const document = {
    documentElement: { dataset },
    currentScript: { parentNode: { querySelectorAll: () => [img] } },
  };
  const window = { addEventListener: (type: string, fn: () => void) => (page.listeners[type] = fn) };
  const setTimeout = (fn: () => void, ms: number) => page.timers.push({ fn, ms });
  new Function("window", "document", "setTimeout", OPENER_BODY_SCRIPT)(window, document, setTimeout);
  return page;
};

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test("the opener holds until its pictures are decoded, then starts", async () => {
  const page = runBodyScript();
  await settle();
  assert.equal(page.dataset.opener, undefined);
  page.decoded();
  await settle();
  assert.equal(page.dataset.opener, "go");
});

test("the opener starts anyway when a picture is slow", () => {
  const page = runBodyScript();
  const fallback = page.timers.find((t) => t.ms === OPENER.maxWaitMs);
  fallback?.fn();
  assert.equal(page.dataset.opener, "go");
});

test("the curtain is removed when the opener's time is up", () => {
  const page = runBodyScript();
  page.timers.find((t) => t.ms === OPENER.maxWaitMs)?.fn();
  page.timers.find((t) => t.ms === OPENER.totalMs)?.fn();
  assert.equal(page.dataset.arrived, "1");
});

test("a tap, a scroll or a key skips the opener", () => {
  for (const type of ["pointerdown", "wheel", "touchmove", "keydown"]) {
    const page = runBodyScript();
    page.listeners[type]();
    assert.equal(page.dataset.arrived, "1", type);
  }
});

test("a repeat visit never starts the opener", () => {
  const page = runBodyScript({ arrived: "1" });
  assert.equal(page.timers.length, 0);
  assert.equal(page.dataset.opener, undefined);
});
