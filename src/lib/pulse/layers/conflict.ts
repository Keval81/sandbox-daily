import type { CategoryMeta, LayerFetchResult, LayerSource } from "../types";
import { conflictIndex } from "../conflict-index";
import { ACTIVE_WARS, WARS_REVIEWED, WARS_SOURCE_URL, type ActiveWar } from "./wars.data";

/** A monthly review with a month's grace. Past it the layer reports dead and
 *  leaves the globe: a war that ended must not sit there as current. */
export const WARS_FRESH_DAYS = 62;

const SOURCE = { id: "wars", label: "Active wars list" };

export const CONFLICT_CATEGORIES: Record<string, CategoryMeta> = {
  majorWar: { label: "Major war", color: "#D7263D", weight: 1.0 },
  war: { label: "War", color: "#C77D8E", weight: 0.75 },
};

/** 100,000 deaths a year reads as the top of the scale; each tenfold drop is a fifth less. */
const severityFromDeaths = (deaths: number): number => Math.max(0, Math.min(1, Math.log10(deaths) / 5));

const deathsLine = (war: ActiveWar): string =>
  `${war.deathsText ?? war.deaths.toLocaleString("en-GB")} deaths${war.deathsYear ? ` in ${war.deathsYear}` : ""}`;

export const createConflictLayer = (
  wars: ActiveWar[] = ACTIVE_WARS,
  reviewed: string = WARS_REVIEWED,
  nowMs: () => number = Date.now
): LayerSource => ({
  id: "conflict",
  label: "Active wars",
  categories: CONFLICT_CATEGORIES,
  categoryOrder: ["majorWar", "war"],
  hideWhenDead: true,
  index: conflictIndex,

  async fetch(): Promise<LayerFetchResult> {
    const reviewedAt = Date.parse(`${reviewed}T00:00:00Z`);
    const ageMs = nowMs() - reviewedAt;
    const live = Number.isFinite(ageMs) && ageMs <= WARS_FRESH_DAYS * 86_400_000;
    if (!live) return { events: [], unplottable: 0, sources: [{ ...SOURCE, live: false }] };

    const events = wars.map((war) => ({
      id: `war:${war.id}`,
      layer: "conflict",
      category: war.tier === "major" ? "majorWar" : "war",
      title: war.name,
      lat: war.lat,
      lon: war.lon,
      date: new Date(reviewedAt).toISOString(),
      since: String(war.since),
      severity: severityFromDeaths(war.deaths),
      severityFrom: "magnitude" as const,
      magnitude: deathsLine(war),
      source: "Wikipedia",
      url: WARS_SOURCE_URL,
    }));
    return { events, unplottable: 0, sources: [{ ...SOURCE, live: true }] };
  },
});

export const conflictLayer = createConflictLayer();
