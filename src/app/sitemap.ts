import type { MetadataRoute } from "next";
import { getAllArticles } from "@/lib/articles";
import { siteUrl } from "@/lib/article-metadata";
import { sitemapEntries } from "@/lib/feed/sitemap";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapEntries(siteUrl(), getAllArticles());
}
