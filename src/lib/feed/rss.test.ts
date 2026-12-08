import test from "node:test";
import assert from "node:assert/strict";
import { buildRss } from "./rss";
import { sitemapEntries } from "./sitemap";
import type { Article } from "../types";

const article = (over: Partial<Article>): Article =>
  ({
    slug: "a-story",
    title: "A story",
    date: "2026-08-27",
    category: "news",
    content: "First paragraph of the story.",
    status: "published",
    tags: [],
    wordCount: 5,
    readTime: 1,
    ...over,
  }) as Article;

test("buildRss lists the newest articles first with absolute links", () => {
  const xml = buildRss("https://example.com", [
    article({ slug: "older", title: "Older", date: "2026-08-01" }),
    article({ slug: "newer", title: "Newer", date: "2026-08-27", category: "tech" }),
  ]);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.indexOf("<title>Newer</title>") < xml.indexOf("<title>Older</title>"));
  assert.match(xml, /<link>https:\/\/example\.com\/tech\/newer<\/link>/);
  assert.match(xml, /<pubDate>Thu, 27 Aug 2026 00:00:00 GMT<\/pubDate>/);
});

test("buildRss escapes markup in headlines and standfirsts", () => {
  const xml = buildRss("https://example.com", [article({ title: "Meta & the <kids> settlement", standfirst: 'A "quiet" win' })]);
  assert.match(xml, /<title>Meta &amp; the &lt;kids&gt; settlement<\/title>/);
  assert.match(xml, /<description>A &quot;quiet&quot; win<\/description>/);
});

test("buildRss caps the feed so it stays a feed, not an archive", () => {
  const many = Array.from({ length: 80 }, (_, i) => article({ slug: `s-${i}` }));
  assert.equal(buildRss("https://example.com", many).match(/<item>/g)?.length, 50);
});

test("sitemapEntries covers the front page, every section, pulse, the info pages and every article", () => {
  const urls = sitemapEntries("https://example.com", [article({ slug: "a-story", category: "sport" })]).map((e) => e.url);
  assert.deepEqual(urls, [
    "https://example.com",
    "https://example.com/news",
    "https://example.com/tech",
    "https://example.com/sport",
    "https://example.com/features",
    "https://example.com/pulse",
    "https://example.com/about",
    "https://example.com/privacy",
    "https://example.com/sport/a-story",
  ]);
});
