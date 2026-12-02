import { getAllArticles } from "@/lib/articles";
import { siteUrl } from "@/lib/article-metadata";
import { buildRss } from "@/lib/feed/rss";

export const revalidate = 600;

export function GET(): Response {
  return new Response(buildRss(siteUrl(), getAllArticles()), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
