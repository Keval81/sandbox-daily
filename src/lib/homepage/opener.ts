/** One clock for the opener, shared by the component and (as CSS variables)
 *  the stylesheet, so the two can never drift apart. Milliseconds. */
export const OPENER = {
  /** First illustration appears. */
  flickAtMs: 60,
  /** The masthead scene replaces the illustrations, full screen. */
  sceneAtMs: 620,
  /** The scene starts shrinking into the masthead's own spot. */
  settleAtMs: 1050,
  settleMs: 850,
  /** The curtain is removed; must outlast the settle. */
  totalMs: 1950,
} as const;

const MIN_FRAME_MS = 34;

/** When each illustration flicks on. Drops illustrations rather than showing
 *  any for less than a frame a slow phone can actually paint. */
export const flickDelays = (frameCount: number): number[] => {
  const window = OPENER.sceneAtMs - OPENER.flickAtMs;
  const count = Math.min(frameCount, Math.floor(window / MIN_FRAME_MS));
  if (count <= 0) return [];
  const gap = Math.floor(window / count);
  return Array.from({ length: count }, (_, i) => OPENER.flickAtMs + i * gap);
};

interface Size {
  width: number;
  height: number;
}

/** How much bigger than its resting masthead size the scene must start to
 *  cover the whole screen. */
export const sceneScale = (scene: Size, screen: Size): number =>
  Math.max(1, screen.width / scene.width, screen.height / scene.height);
