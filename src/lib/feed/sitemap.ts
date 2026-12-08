import type { MetadataRoute } from "next";
import type { Article } from "../types";
import { INFO_PAGES_ENABLED } from "../site/publisher";

const SECTIONS = ["news", "tech", "sport", "features", "pulse"];
const INFO_PAGES = INFO_PAGES_ENABLED ? ["about", "privacy"] : [];

export function sitemapEntries(base: string, articles: Article[]): MetadataRoute.Sitemap {
  return [
    { url: base, changeFrequency: "hourly", priority: 1 },
    ...SECTIONS.map((section) => ({ url: `${base}/${section}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...INFO_PAGES.map((page) => ({ url: `${base}/${page}`, changeFrequency: "monthly" as const, priority: 0.3 })),
    ...articles.map((article) => ({
      url: `${base}/${article.category}/${article.slug}`,
      lastModified: new Date(article.editedAt ?? article.date),
      priority: 0.6,
    })),
  ];
}
