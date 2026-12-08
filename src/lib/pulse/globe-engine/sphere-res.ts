/** Raster floor: below this the halftone dots stop reading as dots. */
const MIN_RES = 96;
/** Past ~1000px the 2048px earth texture has no more detail to give. */
const MAX_RESTING = 1000;
/** Turning is drawn every frame, so it gets a lower ceiling than resting. */
const MAX_TURNING = 760;

export interface SphereResInput {
  /** Globe radius in CSS pixels. */
  radius: number;
  dpr: number;
  moving: boolean;
  /** 1 on a machine that keeps up; lowered by the engine when frames run long. */
  budget: number;
}

/**
 * Side, in pixels, of the square the planet is rasterised into.
 *
 * Sized in device pixels: the old caps (360 turning, 460 resting) were in CSS
 * pixels, so a 720px globe on a 2x screen was drawn at a quarter of the
 * pixels it covered and scaled up, which is what made the big desktop globe
 * look blocky while the small ones looked fine.
 */
export const sphereRes = ({ radius, dpr, moving, budget }: SphereResInput): number => {
  const onScreen = Math.round(2 * radius * dpr);
  const capped = Math.min(onScreen, moving ? MAX_TURNING : MAX_RESTING);
  const scaled = moving ? Math.round(capped * budget) : capped;
  return Math.max(MIN_RES, scaled);
};
