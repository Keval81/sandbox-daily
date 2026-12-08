import type { LayerEvent, LayerIndex } from "./types";
import { clamp } from "./severity";

const DEFAULT_WEIGHT = 0.6;
const MAX_WEIGHT = 1.15;      // the heaviest category weight — normalises intensity to 0..1
const TOP_N = 10;             // the ten worst events set the intensity term
const BREADTH_SCALE = 20;     // significant events needed before breadth saturates
// Roughly a magnitude 5.6 earthquake or a category 2 storm. At the old 0.5 an
// ordinary week's hundred-odd M4.5+ quakes saturated breadth on their own.
const SIGNIFICANT = 0.69;

/** Satellite heat detections are mostly routine burning; see hazardIndex. */
export const HAZARD_AMBIENT: Record<string, number> = { FIRMS: 0.35 };

/** Ported from the prototype (lines 235–245); band colours rebound to site tokens. */
export const scoreBand = (score: number): { band: string; color: string } => {
  if (score >= 75) return { band: "Severe", color: "#FF2D55" };
  if (score >= 50) return { band: "High", color: "#E75D31" };
  if (score >= 25) return { band: "Elevated", color: "#FFD60A" };
  return { band: "Calm", color: "#56A077" };
};

/** Plain-language reading of the score, on the same quarters as scoreBand.
 *  Deliberately not "Severe": the index counts activity, it does not rate risk. */
export const activityLabel = (score: number): string => {
  if (score >= 75) return "Exceptional";
  if (score >= 50) return "Busy";
  if (score >= 25) return "Typical";
  return "Quiet";
};

/**
 * Two terms: intensity (how bad the worst ten are) and breadth (how many
 * significant events there are at all), weighted 62/38. One catastrophic
 * wildfire should not read the same as a planet on fire everywhere.
 */
export const hazardIndex = (
  events: LayerEvent[],
  weights: Record<string, number>,
  /** Sources whose pins are background activity, not declared events, with the
   *  share of their severity that counts. The satellite fire feed keeps its 220
   *  strongest clusters every day, so at full weight it alone pinned the score
   *  at 92 whatever else was happening. */
  ambient: Record<string, number> = {}
): LayerIndex => {
  if (events.length === 0) return { score: 0, ...scoreBand(0) };

  const weighted = events
    .map((e) => clamp(e.severity, 0, 1) * (weights[e.category] ?? DEFAULT_WEIGHT) * (ambient[e.source] ?? 1))
    .sort((a, b) => b - a);

  const top = weighted.slice(0, TOP_N);
  // Squared so the scale has room at the top: an ordinary week's worst ten sit
  // around 0.65, and linear that already spent two thirds of the range.
  const intensity = (top.reduce((a, b) => a + b, 0) / top.length / MAX_WEIGHT) ** 2;
  const significant = weighted.filter((x) => x > SIGNIFICANT).length;
  const breadth = 1 - Math.exp(-significant / BREADTH_SCALE);
  const score = Math.round(100 * clamp(0.62 * intensity + 0.38 * breadth, 0, 1));

  return { score, ...scoreBand(score) };
};
