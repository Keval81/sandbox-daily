import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** Wide enough for the 1440px hero on a 1.5x screen; the generator's 5504px
 *  originals ran to 20 MB, too big for any social network to use as a preview. */
export const HERO_MAX_WIDTH = 2880;
const WEBP_QUALITY = 90;
const RASTER = /\.(png|jpe?g)$/i;

export const webpNameFor = (name: string): string => name.replace(RASTER, ".webp");

export function rewriteImageRefs(markdown: string, renames: Map<string, string>): string {
  return markdown.replace(/\/images\/articles\/([\w.-]+\.[a-z0-9]+)/gi, (whole, name: string) => {
    const to = renames.get(name);
    return to ? `/images/articles/${to}` : whole;
  });
}

/** Converts one file beside itself and removes the original. */
export async function optimiseImage(absPath: string): Promise<string> {
  const { default: sharp } = await import("sharp");
  const target = path.join(path.dirname(absPath), webpNameFor(path.basename(absPath)));
  // A same-named webp is a different picture more often than a copy: a restyled
  // hero beside its stale original. Converting over it would swap a live image.
  if (await stat(target).catch(() => null)) {
    throw new Error(`${path.basename(target)} already exists; not overwriting it with ${path.basename(absPath)}`);
  }
  const tmp = `${target}.tmp`;
  await sharp(absPath)
    .rotate()
    .resize({ width: HERO_MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toFile(tmp);
  await rename(tmp, target);
  await rm(absPath);
  return target;
}

/**
 * Shrinks every PNG or JPEG an article points at and repoints the article.
 * Returns old name to new name for the files it converted.
 */
export async function optimiseArticleImages(
  repo: string,
  vertical: string,
  markdownFilename: string
): Promise<Map<string, string>> {
  const mdPath = path.join(repo, "src/content", vertical, markdownFilename);
  const markdown = await readFile(mdPath, "utf-8");
  const names = new Set([...markdown.matchAll(/\/images\/articles\/([\w.-]+\.[a-z0-9]+)/gi)].map((m) => m[1]));

  const renames = new Map<string, string>();
  for (const name of names) {
    if (!RASTER.test(name)) continue;
    const abs = path.join(repo, "public/images/articles", name);
    if (!(await stat(abs).catch(() => null))) continue;
    await optimiseImage(abs);
    renames.set(name, webpNameFor(name));
  }
  if (renames.size > 0) await writeFile(mdPath, rewriteImageRefs(markdown, renames));
  return renames;
}
