import { categoryKey } from "./category-key";
import { HAZARD_AMBIENT, hazardIndex } from "./hazard-index";
import type { CategoryMeta, LayerEvent, LayerIndex } from "./types";

export interface TopicIndex {
  /** null when the filter holds nothing this layer can score: a zero would
   *  read as "calm" over topics that simply have no score. */
  index: LayerIndex | null;
  topic: string | null;
}

/**
 * The score for whatever the reader has filtered to, on the same scale as the
 * overall index so the two can be compared. null when no filter is active.
 */
export function topicIndex(
  events: LayerEvent[],
  layerId: string,
  categories: Record<string, CategoryMeta>,
  active: Set<string>
): TopicIndex | null {
  if (active.size === 0) return null;
  const chosen = Object.keys(categories).filter((c) => active.has(categoryKey(layerId, c)));
  if (chosen.length === 0) return { index: null, topic: null };

  const weights = Object.fromEntries(Object.entries(categories).map(([k, v]) => [k, v.weight]));
  const scored = events.filter((e) => e.layer === layerId && chosen.includes(e.category));
  return {
    index: hazardIndex(scored, weights, HAZARD_AMBIENT),
    topic: chosen.length === 1 ? categories[chosen[0]].label : `${chosen.length} topics`,
  };
}
