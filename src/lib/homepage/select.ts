import type { Article, Vertical } from "@/lib/types";
import { isLeadEligible } from "./lead";

export const HERO_COUNT = 4;
export const DEFAULT_PER_SECTION = 6;

const VERTICALS: readonly Vertical[] = ["news", "tech", "sport", "features"];

export interface HomepageSelection {
  hero: Article[];
  sections: Record<Vertical, Article[]>;
}

/**
 * The homepage's single selection pass.
 *
 * One pass decides the hero and every section, so the rule lives in one
 * place: the LEAD is printed once and never again below the fold, while each
 * section opens with its own newest story even when the front page also
 * carries it as a brief. (Sections used to skip all four hero stories; a
 * reader opening Sport then found yesterday's piece on top and took the
 * section for stale.)
 *
 * `articles` must arrive newest-first (what getAllArticles returns); the order
 * is preserved, never re-sorted, so the hero's lead stays the newest piece.
 */
export function selectHomepage(
  articles: Article[],
  perSection: number = DEFAULT_PER_SECTION
): HomepageSelection {
  const claimed = new Set<string>();

  // The lead is the newest story ALLOWED to lead, not simply the newest story.
  // Scanning a newest-first list for the first eligible one is the whole
  // recency contest: an operator-flagged sport piece leads only while nothing
  // eligible is newer, then yields on its own — no expiry rule, no pointer to
  // keep correct. Falling back to articles[0] when nothing is eligible is
  // deliberate: a paper always has a lead, and a headless front page is a
  // worse failure than a sport story leading for a day.
  const lead = articles.find(isLeadEligible) ?? articles[0];
  const hero = lead
    ? [lead, ...articles.filter((a) => a.slug !== lead.slug).slice(0, HERO_COUNT - 1)]
    : [];
  if (lead) claimed.add(lead.slug);

  const sections = Object.fromEntries(
    VERTICALS.map((vertical) => [
      vertical,
      articles
        .filter((a) => a.category === vertical && !claimed.has(a.slug))
        .slice(0, perSection),
    ])
  ) as Record<Vertical, Article[]>;

  // Recorded after the fact rather than during: a slug belongs to exactly one
  // vertical, so sections cannot collide with each other — but keeping the set
  // honest means anything added below this line inherits the guarantee.
  for (const list of Object.values(sections)) for (const a of list) claimed.add(a.slug);

  return { hero, sections };
}
