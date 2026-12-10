import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { FLICK_FADE_SHARE, FLICK_GAP_MS, FRAMES_NEEDED, OPENER, OPENER_PREPAINT_SCRIPT, flickDelays, openerBodyScript, openerMarkup } from "./opener";

const stylesheet = (): Promise<string> => readFile(new URL("../../app/globals.css", import.meta.url), "utf8");

// The brief asked for two seconds. SanSan chose (9 Dec 2026) a staged build
// of the scene over that cap; three seconds is the new ceiling.
test("the whole opener runs three seconds or less", () => {
  assert.ok(OPENER.totalMs <= 3000, `opener runs ${OPENER.totalMs}ms`);
});

test("the settle finishes before the opener is cleared away", () => {
  assert.ok(OPENER.settleAtMs + OPENER.settleMs <= OPENER.totalMs);
});

test("with enough illustrations a new one flashes up right until they have faded out", () => {
  const delays = flickDelays(FRAMES_NEEDED + 20);
  const fadedAt = OPENER.settleAtMs + OPENER.settleMs * FLICK_FADE_SHARE;
  assert.equal(delays.length, FRAMES_NEEDED);
  assert.equal(delays[1] - delays[0], FLICK_GAP_MS);
  assert.ok(delays[delays.length - 1] + FLICK_GAP_MS >= fadedAt);
});

test("with few illustrations they are spread to last the distance, not repeated", () => {
  const delays = flickDelays(5);
  const fadedAt = OPENER.settleAtMs + OPENER.settleMs * FLICK_FADE_SHARE;
  assert.equal(delays.length, 5);
  assert.ok(delays[4] + (delays[1] - delays[0]) >= fadedAt);
});

test("no illustration is shown twice", () => {
  const frames = Array.from({ length: FRAMES_NEEDED }, (_, i) => ({ src: `/f${i}.webp` }));
  const html = openerMarkup(frames);
  for (const { src } of frames) assert.equal(html.split(`src="${src}"`).length - 1, 1, src);
  assert.ok(!html.includes("infinite") && !html.includes("arrival-cycle"));
});

test("the tagline gets two beats: each half is held alone before the next thing moves", () => {
  assert.ok(OPENER.checkedAtMs - (OPENER.planetAtMs + OPENER.lineMs) >= 250, "pause after The planet");
  assert.ok(OPENER.settleAtMs - (OPENER.checkedAtMs + OPENER.lineMs) >= 500, "pause after fact-checked");
});

test("the beats come in order: paper opens, the planet, fact-checked, then the page", () => {
  assert.ok(OPENER.openAtMs + OPENER.openMs <= OPENER.planetAtMs);
  assert.ok(OPENER.planetAtMs + OPENER.lineMs <= OPENER.checkedAtMs);
  assert.ok(OPENER.checkedAtMs + OPENER.lineMs <= OPENER.settleAtMs);
});

test("illustrations flick past in order, evenly spaced", () => {
  const delays = flickDelays(4);
  assert.equal(delays.length, 4);
  const gaps = delays.slice(1).map((d, i) => d - delays[i]);
  assert.ok(gaps.every((g) => g === gaps[0] && g > 0));
});

test("flicks nothing when there are no illustrations", () => {
  assert.deepEqual(flickDelays(0), []);
});

test("the stylesheet runs on the same clock as the component", async () => {
  const css = await stylesheet();
  const ms = (name: string): number => Number(css.match(new RegExp(`--opener-${name}: (\\d+)ms`))?.[1]);
  assert.equal(ms("scene-at"), OPENER.sceneAtMs);
  assert.equal(ms("settle-at"), OPENER.settleAtMs);
  assert.equal(ms("settle"), OPENER.settleMs);
  assert.equal(ms("open-at"), OPENER.openAtMs);
  assert.equal(ms("open"), OPENER.openMs);
  assert.equal(ms("planet-at"), OPENER.planetAtMs);
  assert.equal(ms("checked-at"), OPENER.checkedAtMs);
  assert.equal(ms("line"), OPENER.lineMs);
  assert.ok(css.includes(`calc(var(--opener-settle) * ${FLICK_FADE_SHARE})`));
});

interface Visit {
  path?: string;
  search?: string;
  seenBefore?: boolean;
  reducedMotion?: boolean;
  width?: number;
  height?: number;
}

const runPrePaint = (visit: Visit = {}): { arrived: boolean; stored: boolean } => {
  const dataset: Record<string, string> = {};
  const store: Record<string, string> = visit.seenBefore ? { "sd-arrived": "1" } : {};
  const document = { documentElement: { dataset } };
  const window = { innerWidth: visit.width ?? 375, innerHeight: visit.height ?? 812 };
  const location = { pathname: visit.path ?? "/", search: visit.search ?? "" };
  const sessionStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) };
  const matchMedia = () => ({ matches: visit.reducedMotion ?? false });
  new Function("window", "document", "location", "sessionStorage", "matchMedia", OPENER_PREPAINT_SCRIPT)(
    window, document, location, sessionStorage, matchMedia
  );
  return { arrived: dataset.arrived === "1", stored: store["sd-arrived"] === "1" };
};

test("a first visit gets the opener on whichever page it lands on", () => {
  for (const path of ["/", "/news", "/news/some-story", "/tech", "/sport/a-match", "/features", "/pulse", "/about", "/privacy"]) {
    assert.equal(runPrePaint({ path }).arrived, false, path);
  }
});

test("the opener plays once per visit, not again on the next page", () => {
  assert.equal(runPrePaint({ path: "/" }).stored, true);
  assert.equal(runPrePaint({ path: "/news/some-story", seenBefore: true }).arrived, true);
});

test("the back office never gets the opener", () => {
  for (const path of ["/admin", "/admin/commission", "/review", "/review/abc", "/api/markets"]) {
    assert.equal(runPrePaint({ path }).arrived, true, path);
  }
});

test("a path that only starts like a back-office one still gets the opener", () => {
  assert.equal(runPrePaint({ path: "/news/administration-falls" }).arrived, false);
  assert.equal(runPrePaint({ path: "/reviews" }).arrived, false);
});

test("reduced-motion visitors never get the opener", () => {
  assert.equal(runPrePaint({ path: "/news", reducedMotion: true }).arrived, true);
});

test("?opener in the address replays it on a repeat visit", () => {
  assert.equal(runPrePaint({ path: "/news", search: "?opener", seenBefore: true }).arrived, false);
});

test("the opener's markup carries each illustration with its own start time", () => {
  const html = openerMarkup([{ src: "/a.webp", srcSet: "/a.webp 1x" }, { src: "/b.webp" }]);
  const delays = flickDelays(2);
  assert.ok(html.includes(`src="/a.webp"`) && html.includes(`srcset="/a.webp 1x"`) && html.includes(`src="/b.webp"`));
  assert.ok(html.includes(`animation-delay:${delays[0]}ms`) && html.includes(`animation-delay:${delays[1]}ms`));
});

test("the opener's markup always carries the nameplate, with the seller as its X", () => {
  const html = openerMarkup([]);
  assert.ok(html.includes("arrival-title"));
  assert.ok(html.includes(`class="title-x"`) && html.includes("/images/masthead/seller-x.webp"));
  assert.ok(html.includes("/images/masthead/seller-shut.webp"), "the paper-shut pose he opens from");
  assert.ok(!html.includes("arrival-flick"));
});

test("the opener's markup escapes an illustration address that could break out of it", () => {
  const html = openerMarkup([{ src: `/a"><script>x</script>.webp` }]);
  assert.ok(!html.includes("<script>"));
});

interface FakePage {
  dataset: Record<string, string>;
  timers: { fn: () => void; ms: number }[];
  listeners: Record<string, () => void>;
  inserted: string[];
  decoded: () => void;
}

const MARKUP = `<p class="x">it's "here"</p>`;

const runBodyScript = (dataset: Record<string, string> = {}): FakePage => {
  const page: FakePage = { dataset, timers: [], listeners: {}, inserted: [], decoded: () => undefined };
  const img = { decode: () => new Promise<void>((resolve) => (page.decoded = resolve)) };
  const curtain = {
    insertAdjacentHTML: (_: string, html: string) => page.inserted.push(html),
    querySelectorAll: () => (page.inserted.length ? [img] : []),
  };
  const document = { documentElement: { dataset }, currentScript: { parentNode: curtain } };
  const window = { addEventListener: (type: string, fn: () => void) => (page.listeners[type] = fn) };
  const setTimeout = (fn: () => void, ms: number) => page.timers.push({ fn, ms });
  new Function("window", "document", "setTimeout", openerBodyScript(MARKUP))(window, document, setTimeout);
  return page;
};

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test("a first visit builds the opener's pictures into the page", () => {
  assert.deepEqual(runBodyScript().inserted, [MARKUP]);
});

test("a repeat visit builds nothing, so it downloads none of the opener's pictures", () => {
  const page = runBodyScript({ arrived: "1" });
  assert.deepEqual(page.inserted, []);
  assert.equal(page.timers.length, 0);
  assert.equal(page.dataset.opener, undefined);
});

test("the opener's script cannot be closed early by the markup it carries", () => {
  assert.ok(!openerBodyScript("</script><script>alert(1)</script>").includes("</script>"));
});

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
  page.timers.find((t) => t.ms === OPENER.maxWaitMs)?.fn();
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
