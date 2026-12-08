/** More pins of one kind than this turns a phone-sized globe into confetti. */
export const SMALL_GLOBE_MAX_PER_KIND = 20;

/**
 * The kinds to leave off a small globe: those with so many events that they
 * bury everything else. Decided from the counts rather than a list of names,
 * so a quiet week for fires shows fires. If every kind is busy nothing is
 * hidden: an empty globe is worse than a crowded one.
 */
export const busyPlateKeys = (
  rows: readonly { key: string; count: number }[],
  max: number = SMALL_GLOBE_MAX_PER_KIND
): Set<string> => {
  const busy = rows.filter((r) => r.count > max).map((r) => r.key);
  return busy.length === rows.length ? new Set() : new Set(busy);
};
