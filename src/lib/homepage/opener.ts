/** One clock for the opener, shared by the component, its inline scripts and
 *  (as CSS variables) the stylesheet, so they can never drift apart. Ms. */
export const OPENER = {
  /** First illustration appears, behind the nameplate. */
  flickAtMs: 60,
  /** The seller throws the paper open and becomes the X: the first motion. */
  openAtMs: 150,
  openMs: 420,
  /** "The planet," comes in under the nameplate. A pause. Then "fact-checked".
   *  Another pause, both on screen, before anything else moves. */
  planetAtMs: 600,
  checkedAtMs: 1100,
  lineMs: 250,
  /** The illustrations start to fade, still flicking. */
  sceneAtMs: 1850,
  /** The nameplate starts pulling back to the masthead; the page rises in. */
  settleAtMs: 1850,
  settleMs: 600,
  /** The curtain is removed; must outlast the settle. */
  totalMs: 2500,
  /** Longest the opener waits for its pictures before starting anyway. */
  maxWaitMs: 600,
} as const;

/** The illustrations and the dark behind them take this share of the settle
 *  to fade away. Mirrors the 0.7 in .arrival-flick (opener.test.ts checks). */
export const FLICK_FADE_SHARE = 0.7;

/** How long each illustration holds before the next replaces it. */
export const FLICK_GAP_MS = 90;

/** The flicking runs from the first illustration until they have faded out. */
const flickWindowMs = (): number => OPENER.settleAtMs + OPENER.settleMs * FLICK_FADE_SHARE - OPENER.flickAtMs;

/** How many different illustrations it takes to flick the whole way without
 *  showing any of them twice. */
export const FRAMES_NEEDED = Math.ceil(flickWindowMs() / FLICK_GAP_MS);

/** When each illustration flicks on. Each is shown once. With fewer than
 *  FRAMES_NEEDED they are spread out to last the distance, never repeated. */
export const flickDelays = (frameCount: number): number[] => {
  const count = Math.min(frameCount, FRAMES_NEEDED);
  if (count <= 0) return [];
  const gap = Math.max(FLICK_GAP_MS, Math.ceil(flickWindowMs() / count));
  return Array.from({ length: count }, (_, i) => OPENER.flickAtMs + i * gap);
};

/** Pages that never open with the opener: the back office and the API. */
const NO_OPENER = /^\/(admin|review|api)(\/|$)/;

/** Runs in <head>, before anything paints. Decides whether this page load
 *  gets the opener: the first public page of a visit does, whichever page
 *  that is; a later page, the back office and reduced-motion visitors do not
 *  (`?opener` replays it, for review). Stamped here so a page that will not
 *  play it never flashes the curtain. */
export const OPENER_PREPAINT_SCRIPT = [
  "(function(){var d=document.documentElement;",
  'try{var k="sd-arrived";',
  "if(" + String(NO_OPENER) + ".test(location.pathname)",
  "||(sessionStorage.getItem(k)&&!/[?&]opener\\b/.test(location.search))",
  '||matchMedia("(prefers-reduced-motion: reduce)").matches){d.dataset.arrived="1"}',
  'sessionStorage.setItem(k,"1")}catch(e){d.dataset.arrived="1"}})()',
].join("");

/**
 * The flick pictures cover the screen, so on a tall phone they are drawn far
 * wider than the screen is. Each is up for under a tenth of a second and
 * there are dozens, so they are fetched well under full size.
 */
export const FLICK_SIZES = "(max-aspect-ratio: 16/9) 50vh, 45vw";

/** The masthead band, back to front: starry sky, dunes. The newspaper
 *  seller is not a plane: he stands in the nameplate as its X. */
export const SCENE_LAYERS = ["stars", "dunes"] as const;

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
  return [
    flick && `<div class="arrival-flick" style="${PAN}">${flick}</div>`,
    `<div class="arrival-scrim" style="${FILL}"></div>`,
    `<div class="arrival-inner"><p class="arrival-title">Sandbo<span class="title-x-slot"><img class="title-x title-x--shut" alt="" src="/images/masthead/seller-shut.webp" width="231" height="668"><img class="title-x" alt="" src="/images/masthead/seller-x.webp" width="451" height="640"></span> <em>Daily</em></p>`,
    `<p class="arrival-line font-mono"><span class="arrival-line-part arrival-line-part--planet">The planet,</span> <span class="arrival-line-part arrival-line-part--checked">fact-checked</span></p></div>`,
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
