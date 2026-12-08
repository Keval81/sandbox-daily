import { categoryKey } from "./category-key";
import { conflictIndex } from "./conflict-index";
import { HAZARD_AMBIENT, hazardIndex, scoreBand } from "./hazard-index";
import type { CategoryMeta, LayerEvent, LayerIndex } from "./types";

export interface TopicIndex {
  /** null when the filter holds nothing any layer can score: a zero would
   *  read as "calm" over topics that simply have no score. */
  index: LayerIndex | null;
  topic: string | null;
}

interface TopicLayer {
  id: string;
  categories: Record<string, CategoryMeta>;
}

interface Scorer {
  score: (events: LayerEvent[], categories: Record<string, CategoryMeta>) => LayerIndex;
  /** What to call the layer when every one of its topics is chosen. */
  whole?: string;
}

/** Layers that can be scored, by id. A layer missing here (headlines) has no score. */
const SCORERS: Record<string, Scorer> = {
  hazards: {
    score: (events, categories) =>
      hazardIndex(
        events,
        Object.fromEntries(Object.entries(categories).map(([k, v]) => [k, v.weight])),
        HAZARD_AMBIENT
      ),
  },
  conflict: { score: (events) => conflictIndex(events), whole: "Active wars" },
};

/**
 * The score for whatever the reader has filtered to, on the same 0–100 scale as
 * the overall index. null when no filter is active. A filter that spans layers
 * averages their readings: the scales measure different things, so neither
 * should drown the other.
 */
export function topicIndex(events: LayerEvent[], layers: TopicLayer[], active: Set<string>): TopicIndex | null {
  if (active.size === 0) return null;

  const parts = layers.flatMap((layer) => {
    const scorer = SCORERS[layer.id];
    const chosen = Object.keys(layer.categories).filter((c) => active.has(categoryKey(layer.id, c)));
    if (!scorer || chosen.length === 0) return [];
    const scored = events.filter((e) => e.layer === layer.id && chosen.includes(e.category));
    const whole = chosen.length === Object.keys(layer.categories).length ? scorer.whole : undefined;
    return [{ layer, chosen, whole, index: scorer.score(scored, layer.categories) }];
  });
  if (parts.length === 0) return { index: null, topic: null };

  const chosenCount = parts.reduce((n, p) => n + p.chosen.length, 0);
  if (parts.length === 1) {
    const [only] = parts;
    const topic =
      only.whole ?? (chosenCount === 1 ? only.layer.categories[only.chosen[0]].label : `${chosenCount} topics`);
    return { index: only.index, topic };
  }

  const score = Math.round(parts.reduce((sum, p) => sum + p.index.score, 0) / parts.length);
  return { index: { score, ...scoreBand(score) }, topic: `${chosenCount} topics` };
}
