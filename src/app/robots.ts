import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/article-metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin/", "/review", "/api/"] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
