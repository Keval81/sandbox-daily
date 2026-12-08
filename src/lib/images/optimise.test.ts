import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { HERO_MAX_WIDTH, optimiseArticleImages, rewriteImageRefs, webpNameFor } from "./optimise";

const makeRepo = async (): Promise<string> => {
  const repo = await mkdtemp(path.join(tmpdir(), "sd-images-"));
  await mkdir(path.join(repo, "public/images/articles"), { recursive: true });
  await mkdir(path.join(repo, "src/content/news"), { recursive: true });
  return repo;
};
const png = (width: number, height: number): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).png().toBuffer();

test("webpNameFor swaps a raster extension and leaves webp alone", () => {
  assert.equal(webpNameFor("a-story.png"), "a-story.webp");
  assert.equal(webpNameFor("a-story-inline-1.JPG"), "a-story-inline-1.webp");
  assert.equal(webpNameFor("a-story.webp"), "a-story.webp");
});

test("rewriteImageRefs repoints only the renamed files", () => {
  const md = 'heroImage: "/images/articles/a.png"\n![x](/images/articles/a-inline-1.png) ![y](/images/articles/ab.png)';
  const out = rewriteImageRefs(md, new Map([["a.png", "a.webp"], ["a-inline-1.png", "a-inline-1.webp"]]));
  assert.equal(out, 'heroImage: "/images/articles/a.webp"\n![x](/images/articles/a-inline-1.webp) ![y](/images/articles/ab.png)');
});

test("an article's oversized PNG becomes a smaller, narrower webp and the article points at it", async () => {
  const repo = await makeRepo();
  const images = path.join(repo, "public/images/articles");
  await writeFile(path.join(images, "a-story.png"), await png(3200, 1800));
  const md = path.join(repo, "src/content/news/a-story.md");
  await writeFile(md, '---\nheroImage: "/images/articles/a-story.png"\n---\nBody');

  const before = (await stat(path.join(images, "a-story.png"))).size;
  const renames = await optimiseArticleImages(repo, "news", "a-story.md");

  assert.deepEqual([...renames], [["a-story.png", "a-story.webp"]]);
  assert.deepEqual(await readdir(images), ["a-story.webp"]);
  const meta = await sharp(path.join(images, "a-story.webp")).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, HERO_MAX_WIDTH);
  assert.ok((await stat(path.join(images, "a-story.webp"))).size < before);
  assert.match(await readFile(md, "utf-8"), /\/images\/articles\/a-story\.webp/);
});

test("a small image is converted but never enlarged, and a second run changes nothing", async () => {
  const repo = await makeRepo();
  const images = path.join(repo, "public/images/articles");
  await writeFile(path.join(images, "b.png"), await png(800, 450));
  const md = path.join(repo, "src/content/news/b.md");
  await writeFile(md, 'heroImage: "/images/articles/b.png"');

  await optimiseArticleImages(repo, "news", "b.md");
  assert.equal((await sharp(path.join(images, "b.webp")).metadata()).width, 800);
  assert.equal((await optimiseArticleImages(repo, "news", "b.md")).size, 0);
});

test("an existing webp of the same name is never overwritten", async () => {
  const repo = await makeRepo();
  const images = path.join(repo, "public/images/articles");
  await writeFile(path.join(images, "d.png"), await png(800, 450));
  await writeFile(path.join(images, "d.webp"), "the live picture");
  await writeFile(path.join(repo, "src/content/news/d.md"), 'heroImage: "/images/articles/d.png"');

  await assert.rejects(optimiseArticleImages(repo, "news", "d.md"), /already exists/);
  assert.equal(await readFile(path.join(images, "d.webp"), "utf-8"), "the live picture");
  assert.deepEqual(await readdir(images), ["d.png", "d.webp"]);
});

test("a reference to a file that is not on disk is left alone", async () => {
  const repo = await makeRepo();
  const md = path.join(repo, "src/content/news/c.md");
  await writeFile(md, 'heroImage: "/images/articles/missing.png"');
  assert.equal((await optimiseArticleImages(repo, "news", "c.md")).size, 0);
  assert.match(await readFile(md, "utf-8"), /missing\.png/);
});
