/**
 * One-off backfill, safe to re-run: shrinks every PNG/JPEG under
 * public/images/articles to webp and repoints the articles that use them.
 * New articles are handled at publish time (src/lib/review/publish.ts).
 *
 *   node --import tsx scripts/optimise-images.ts
 */
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { optimiseImage, rewriteImageRefs, webpNameFor } from "../src/lib/images/optimise";

const repo = process.cwd();
const imagesDir = path.join(repo, "public/images/articles");
const contentDir = path.join(repo, "src/content");

const main = async (): Promise<void> => {
  const renames = new Map<string, string>();
  let before = 0;
  let after = 0;
  for (const name of await readdir(imagesDir)) {
    if (!/\.(png|jpe?g)$/i.test(name)) continue;
    const abs = path.join(imagesDir, name);
    if (await stat(path.join(imagesDir, webpNameFor(name))).catch(() => null)) {
      process.stdout.write(`skipped ${name}: a webp of the same name already exists\n`);
      continue;
    }
    before += (await stat(abs)).size;
    after += (await stat(await optimiseImage(abs))).size;
    renames.set(name, webpNameFor(name));
  }

  let articles = 0;
  for (const vertical of await readdir(contentDir)) {
    const dir = path.join(contentDir, vertical);
    if (!(await stat(dir)).isDirectory()) continue;
    for (const file of await readdir(dir)) {
      if (!file.endsWith(".md")) continue;
      const md = await readFile(path.join(dir, file), "utf-8");
      const next = rewriteImageRefs(md, renames);
      if (next === md) continue;
      await writeFile(path.join(dir, file), next);
      articles += 1;
    }
  }
  const mb = (n: number): string => `${(n / 1_048_576).toFixed(0)} MB`;
  process.stdout.write(`${renames.size} images: ${mb(before)} to ${mb(after)}; ${articles} articles repointed\n`);
};

main().catch((err: unknown) => {
  process.stderr.write(`optimise-images failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
