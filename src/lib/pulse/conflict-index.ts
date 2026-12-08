import type { LayerEvent, LayerIndex } from "./types";
import { scoreBand } from "./hazard-index";

const MAJOR_POINTS = 1;
const MINOR_POINTS = 0.4;
/** Points at which the scale is full: twenty major wars at once. */
const FULL_SCALE = 20;

const reading = (score: number): string => {
  if (score >= 75) return "Very high";
  if (score >= 50) return "High";
  if (score >= 25) return "Moderate";
  return "Low";
};

const NOTE =
  "Counts the wars being fought right now. A major war (10,000 or more deaths a year) counts 1 and a smaller " +
  "war (1,000 or more) counts 0.4; twenty points fills the scale. It moves when a war starts, ends or changes " +
  "size, not day to day, and it is kept out of the overall activity index for that reason.";

/**
 * A count, not a live reading: wars last years, so scoring them like the
 * week's earthquakes would pin any shared score high and hide everything else.
 */
export const conflictIndex = (events: LayerEvent[]): LayerIndex => {
  const points = events.reduce((sum, e) => sum + (e.category === "majorWar" ? MAJOR_POINTS : MINOR_POINTS), 0);
  const score = Math.round(100 * Math.min(1, points / FULL_SCALE));
  return { score, ...scoreBand(score), label: reading(score), note: NOTE };
};
