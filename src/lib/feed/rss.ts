import { articleDescription } from "../article-metadata";
import type { Article } from "../types";

const MAX_ITEMS = 50;

const escapeXml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const time = (article: Article): number => new Date(article.date).getTime();

export function buildRss(base: string, articles: Article[]): string {
  const items = [...articles]
    .sort((a, b) => time(b) - time(a))
    .slice(0, MAX_ITEMS)
    .map((article) => {
      const link = `${base}/${article.category}/${article.slug}`;
      return [
        "    <item>",
        `      <title>${escapeXml(article.title)}</title>`,
        `      <link>${link}</link>`,
        `      <guid isPermaLink="true">${link}</guid>`,
        `      <category>${escapeXml(article.category)}</category>`,
        `      <pubDate>${new Date(article.date).toUTCString()}</pubDate>`,
        `      <description>${escapeXml(articleDescription(article))}</description>`,
        "    </item>",
      ].join("\n");
    });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>Sandbox Daily</title>",
    `    <link>${base}</link>`,
    "    <description>News, tech, sport and features from Sandbox Daily.</description>",
    "    <language>en-gb</language>",
    `    <atom:link href="${base}/feed.xml" rel="self" type="application/rss+xml" />`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
