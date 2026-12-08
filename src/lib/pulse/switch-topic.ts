/**
 * Turns one topic on or off, for controls that read as switches.
 *
 * `active` uses the page's own convention: an empty set means no filter, so
 * everything shows. Switching one off from there has to name every other
 * topic; switching the last hidden one back on returns to the empty set, so
 * the unfiltered score and counts come back rather than a filter that happens
 * to match everything. The last topic showing stays on: an empty globe reads
 * as a broken page.
 */
export const switchTopic = (
  active: ReadonlySet<string>,
  key: string,
  all: readonly string[]
): Set<string> => {
  const showing = new Set(active.size === 0 ? all : active);
  if (showing.has(key)) {
    if (showing.size === 1) return new Set(showing);
    showing.delete(key);
  } else {
    showing.add(key);
  }
  return all.every((k) => showing.has(k)) ? new Set() : showing;
};
