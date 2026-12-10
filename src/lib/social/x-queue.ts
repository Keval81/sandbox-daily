import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { X_CAPTION_LIMIT_WITH_LINK } from "./x-limits";

export { X_CAPTION_LIMIT_WITH_LINK };

export interface XQueueEntry {
  vertical: string;
  slug: string;
  url: string;
  caption: string;
  /** Site path of the illustration, for queues that post a picture (YouTube). */
  image?: string;
  status: "pending" | "posted" | "failed";
  queuedAt: string;
  postedAt?: string;
  postId?: string;
  error?: string;
}

export type EnqueueResult = { queued: true } | { queued: false; reason: string };

export function composeXPost(caption: string, url: string): string {
  return `${caption.trim()}\n\n${url}`;
}

const entryFile = (dir: string, slug: string): string => path.join(dir, `${slug}.json`);

async function readEntry(dir: string, slug: string): Promise<XQueueEntry | null> {
  try {
    return JSON.parse(await readFile(entryFile(dir, slug), "utf-8")) as XQueueEntry;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

const writeEntry = (dir: string, entry: XQueueEntry): Promise<void> =>
  writeFile(entryFile(dir, entry.slug), `${JSON.stringify(entry, null, 2)}\n`, "utf-8");

/**
 * Queues one post for an approved story. Once per story, ever: approving
 * again (or a second tap) must not put the same story on X twice, so an
 * existing entry wins whatever state it is in.
 */
export async function enqueueXPost(
  dir: string,
  story: { vertical: string; slug: string; caption: string; siteUrl: string; image?: string },
  now: Date = new Date()
): Promise<EnqueueResult> {
  const caption = story.caption.trim();
  if (!caption) return { queued: false, reason: "no X caption" };
  const length = [...caption].length;
  if (length > X_CAPTION_LIMIT_WITH_LINK) {
    const over = length - X_CAPTION_LIMIT_WITH_LINK;
    return {
      queued: false,
      reason: `X caption is ${over} character${over === 1 ? "" : "s"} too long to fit with the link (${length}/${X_CAPTION_LIMIT_WITH_LINK})`,
    };
  }

  await mkdir(dir, { recursive: true });
  if (await readEntry(dir, story.slug)) return { queued: false, reason: "already queued" };

  await writeEntry(dir, {
    vertical: story.vertical,
    slug: story.slug,
    url: `${story.siteUrl.replace(/\/+$/, "")}/${story.vertical}/${story.slug}`,
    caption,
    ...(story.image ? { image: story.image } : {}),
    status: "pending",
    queuedAt: now.toISOString(),
  });
  return { queued: true };
}

/** A still-image post is nothing without its picture, so no image means no entry. */
export function enqueueYouTubeStill(
  dir: string,
  story: { vertical: string; slug: string; caption: string; siteUrl: string; image?: string },
  now?: Date
): Promise<EnqueueResult> {
  if (!story.image) return Promise.resolve({ queued: false, reason: "no illustration" });
  return enqueueXPost(dir, story, now);
}

/** Every entry, oldest first. */
export async function listXQueue(dir: string): Promise<XQueueEntry[]> {
  const names = await readdir(dir).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return [] as string[];
    throw err;
  });
  const entries = await Promise.all(
    names.filter((n) => n.endsWith(".json")).map((n) => readEntry(dir, n.replace(/\.json$/, "")))
  );
  return entries
    .filter((e): e is XQueueEntry => e !== null)
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

/**
 * Pending posts whose story is reachable. A post that goes out before the
 * deploy finishes links to a 404 and X caches the missing preview card.
 */
export async function dueXPosts(dir: string, isLive: (url: string) => Promise<boolean>): Promise<XQueueEntry[]> {
  const pending = (await listXQueue(dir)).filter((e) => e.status === "pending");
  const live = await Promise.all(pending.map((e) => isLive(e.url).catch(() => false)));
  return pending.filter((_, i) => live[i]);
}

/** Records how a post ended. Failures stay failed: a retry is a person's call,
 *  because the usual cause (X refused it) does not fix itself. */
export async function markXPost(
  dir: string,
  slug: string,
  outcome: { status: "posted"; postId: string } | { status: "failed"; error: string },
  now: Date = new Date()
): Promise<void> {
  const entry = await readEntry(dir, slug);
  if (!entry) throw new Error(`not in the X queue: ${slug} (looked in ${dir})`);
  await writeEntry(
    dir,
    outcome.status === "posted"
      ? { ...entry, status: "posted", postId: outcome.postId, postedAt: now.toISOString(), error: undefined }
      : { ...entry, status: "failed", error: outcome.error }
  );
}

/**
 * Queues a story that went out before the tick box existed, or without it
 * ticked. Published stories only: a pending one has no page to link to.
 */
export async function queuePublishedStory(
  contentRoot: string,
  queueDir: string,
  vertical: string,
  slug: string,
  siteUrl: string,
  enqueue: typeof enqueueXPost = enqueueXPost
): Promise<EnqueueResult> {
  const dir = path.join(contentRoot, vertical);
  const names = await readdir(dir).catch(() => [] as string[]);
  for (const name of names.filter((n) => n.endsWith(".md"))) {
    const { data } = matter(await readFile(path.join(dir, name), "utf-8"));
    if (data.slug !== slug && name.replace(/\.md$/, "") !== slug) continue;
    if (data.status !== "published") {
      return { queued: false, reason: `${vertical}/${slug} is ${String(data.status)}, not published` };
    }
    const caption = typeof data.social_post === "string" ? data.social_post : "";
    const image = typeof data.hero_image === "string" ? data.hero_image : undefined;
    return enqueue(queueDir, { vertical, slug, caption, siteUrl, image });
  }
  return { queued: false, reason: `no story with slug ${slug} in ${dir}` };
}
