/** One clock for the opener, shared by the component, its inline scripts and
 *  (as CSS variables) the stylesheet, so they can never drift apart. Ms. */
export const OPENER = {
  /** First illustration appears. */
  flickAtMs: 60,
  /** The masthead scene takes over from the illustrations, full screen. */
  sceneAtMs: 780,
  /** The scene starts drawing up into the masthead's own spot. */
  settleAtMs: 1150,
  settleMs: 800,
  /** The curtain is removed; must outlast the settle. */
  totalMs: 1950,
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

/** Runs in <head>, before anything paints: tells the stylesheet how far to
 *  blow the scene up. Done here, from the screen size alone, so the motion
 *  never waits on (or jumps at) hydration. Same sum as sceneScale. */
export const OPENER_HEAD_SCRIPT =
  `(function(){var w=window.innerWidth,h=window.innerHeight,` +
  `c=function(a,v,b){return Math.min(b,Math.max(a,v))},` +
  `s=c(${art.minPx},w*${art.vw / 100},${art.maxPx})+c(${sky.minPx},w*${sky.vw / 100},${sky.maxPx});` +
  `document.documentElement.style.setProperty("--sc-s",String(Math.max(1,h/s)))})()`;

/** Runs straight after the curtain's markup. Holds the opener until its
 *  pictures are decoded (so none pops in half-way), starts every animation
 *  together, removes the curtain when the time is up, and lets a tap, a
 *  scroll or a key skip it. No React: it must not depend on hydration. */
export const OPENER_BODY_SCRIPT = [
  "(function(){var d=document.documentElement;if(d.dataset.arrived)return;",
  "var c=document.currentScript.parentNode,",
  "done=function(){d.dataset.arrived='1'},",
  "go=function(){if(d.dataset.opener)return;d.dataset.opener='go';setTimeout(done," + OPENER.totalMs + ")};",
  "['wheel','touchmove','keydown','pointerdown'].forEach(function(t){window.addEventListener(t,done,{once:true,passive:true})});",
  "var p=[].slice.call(c.querySelectorAll('img')).map(function(i){return i.decode?i.decode().catch(function(){}):null});",
  "if(document.fonts&&document.fonts.ready)p.push(document.fonts.ready);",
  "Promise.all(p).then(go,go);setTimeout(go," + OPENER.maxWaitMs + ")})()",
].join("");
