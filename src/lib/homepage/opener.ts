/** One clock for the opener, shared by the component, its inline scripts and
 *  (as CSS variables) the stylesheet, so they can never drift apart. Ms. */
export const OPENER = {
  /** First illustration appears. */
  flickAtMs: 60,
  /** The masthead scene takes over from the illustrations, full screen. */
  sceneAtMs: 700,
  /** The scene starts drawing up into the masthead's own spot. */
  settleAtMs: 1700,
  settleMs: 700,
  /** The curtain is removed; must outlast the settle. */
  totalMs: 2400,
  /** Longest the opener waits for its pictures before starting anyway. */
  maxWaitMs: 600,
} as const;

/** The masthead scene's height in CSS pixels: artwork plus the strip of sky
 *  above it. Mirrors --scene-art-h and --scene-sky-h in globals.css. */
export const SCENE = {
  art: { minPx: 190, vw: 25, maxPx: 420 },
  sky: { minPx: 35, vw: 6, maxPx: 74 },
} as const;

const clamp = (min: number, value: number, max: number): number => Math.min(max, Math.max(min, value));

export const sceneHeight = (screenWidth: number): number =>
  clamp(SCENE.art.minPx, (screenWidth * SCENE.art.vw) / 100, SCENE.art.maxPx) +
  clamp(SCENE.sky.minPx, (screenWidth * SCENE.sky.vw) / 100, SCENE.sky.maxPx);

interface Size {
  width: number;
  height: number;
}

/** How much bigger than its resting masthead size the scene must start to
 *  cover the whole screen. */
export const sceneScale = (screen: Size): number => Math.max(1, screen.height / sceneHeight(screen.width));

const MIN_FRAME_MS = 60;

/** When each illustration flicks on. Drops illustrations rather than showing
 *  any too briefly to register as a picture. */
export const flickDelays = (frameCount: number): number[] => {
  const window = OPENER.sceneAtMs - OPENER.flickAtMs;
  const count = Math.min(frameCount, Math.floor(window / MIN_FRAME_MS));
  if (count <= 0) return [];
  const gap = Math.floor(window / count);
  return Array.from({ length: count }, (_, i) => OPENER.flickAtMs + i * gap);
};

const { art, sky } = SCENE;

/** Pages that never open with the opener: the back office and the API. */
const NO_OPENER = /^\/(admin|review|api)(\/|$)/;

/** Runs in <head>, before anything paints. Decides whether this page load
 *  gets the opener: the first public page of a visit does, whichever page
 *  that is; a later page, the back office and reduced-motion visitors do not
 *  (`?opener` replays it, for review). Stamped here so a page that will not
 *  play it never flashes the curtain. It also tells the stylesheet how far
 *  to blow the scene up, from the screen size alone, so the motion never
 *  waits on (or jumps at) hydration. Same sum as sceneScale. */
export const OPENER_PREPAINT_SCRIPT = [
  "(function(){var d=document.documentElement;",
  'try{var k="sd-arrived";',
  "if(" + String(NO_OPENER) + ".test(location.pathname)",
  "||(sessionStorage.getItem(k)&&!/[?&]opener\\b/.test(location.search))",
  '||matchMedia("(prefers-reduced-motion: reduce)").matches){d.dataset.arrived="1"}',
  'sessionStorage.setItem(k,"1")}catch(e){d.dataset.arrived="1"}',
  "var w=window.innerWidth,h=window.innerHeight,",
  "c=function(a,v,b){return Math.min(b,Math.max(a,v))},",
  "s=c(" + art.minPx + ",w*" + art.vw / 100 + "," + art.maxPx + ")+c(" + sky.minPx + ",w*" + sky.vw / 100 + "," + sky.maxPx + ");",
  'd.style.setProperty("--sc-s",String(Math.max(1,h/s)))})()',
].join("");

/** Back to front: sky and planet, skyline, dunes, newspaper seller. */
/**
 * The flick pictures cover the screen, so on a tall phone they are drawn far
 * wider than the screen is. Sized for that, short of the very largest file.
 */
export const FLICK_SIZES = "(max-aspect-ratio: 16/9) 70vh, 60vw";

export const SCENE_LAYERS = ["sky", "city", "dunes", "seller"] as const;

export interface OpenerFrame {
  src: string;
  srcSet?: string;
}

const attr = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Inline, not in the stylesheet: if the stylesheet is late or stale these
// would otherwise render as a stack of pictures on top of the page.
const FILL = "position:absolute;inset:0";
// Wider than the screen so the camera has room to travel across the shot.
const PAN = "position:absolute;top:0;bottom:0;left:-9%;right:-9%";
const FRAME = `${FILL};width:100%;height:100%;object-fit:cover;opacity:0`;

/** Everything inside the curtain, as markup. Kept out of the served page and
 *  built by the body script only when the opener is going to play, so a
 *  repeat visit downloads none of its pictures. */
export const openerMarkup = (frames: readonly OpenerFrame[]): string => {
  const delays = flickDelays(frames.length);
  const flick = delays
    .map((delay, i) => {
      const { src, srcSet } = frames[i];
      const set = srcSet ? ` srcset="${attr(srcSet)}" sizes="${FLICK_SIZES}"` : "";
      return `<img class="arrival-frame" alt="" src="${attr(src)}"${set} style="${FRAME};animation-delay:${delay}ms">`;
    })
    .join("");
  const planes = SCENE_LAYERS.map(
    (layer) =>
      `<img class="masthead-scene-layer masthead-scene-layer--${layer}" alt="" src="/images/masthead/${layer}-4k.webp" width="4096" height="1024">`
  ).join("");
  return [
    flick && `<div class="arrival-flick" style="${PAN}">${flick}</div>`,
    `<div class="arrival-scrim" style="${FILL}"></div>`,
    `<div class="arrival-scene"><div class="masthead-scene">${planes}</div></div>`,
    `<div class="arrival-inner"><p class="arrival-title">Sandbox <em>Daily</em></p>`,
    `<p class="arrival-line font-mono">The planet, fact-checked</p></div>`,
  ]
    .filter(Boolean)
    .join("");
};

/** Runs inside the curtain. When the opener is going to play it builds the
 *  curtain's contents, holds until the pictures are decoded (so none pops in
 *  half-way), starts every animation together, removes the curtain when the
 *  time is up, and lets a tap, a scroll or a key skip it. No React: it must
 *  not depend on hydration. */
export const openerBodyScript = (markup: string): string =>
  [
    "(function(){var d=document.documentElement;if(d.dataset.arrived)return;",
    "var c=document.currentScript.parentNode,",
    "done=function(){d.dataset.arrived='1'},",
    "go=function(){if(d.dataset.opener)return;d.dataset.opener='go';setTimeout(done," + OPENER.totalMs + ")};",
    "c.insertAdjacentHTML('beforeend'," + JSON.stringify(markup).replace(/</g, "\\u003c") + ");",
    "['wheel','touchmove','keydown','pointerdown'].forEach(function(t){window.addEventListener(t,done,{once:true,passive:true})});",
    "var p=[].slice.call(c.querySelectorAll('img')).map(function(i){return i.decode?i.decode().catch(function(){}):null});",
    "if(document.fonts&&document.fonts.ready)p.push(document.fonts.ready);",
    "Promise.all(p).then(go,go);setTimeout(go," + OPENER.maxWaitMs + ")})()",
  ].join("");
