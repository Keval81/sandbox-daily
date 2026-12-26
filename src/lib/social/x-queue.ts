import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { writeDurably } from "./durable";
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

/**
 * `pending → building → ready → approved → posting → posted`, with side exits
 * `failed` (build), `rejected` (Keval) and `post_failed` (platform). `made` is the old
 * builder's end state and is only ever read. The moves live in reel-queue.ts.
 */
export type ReelStatus = "pending" | "building" | "ready" | "approved" | "posting" | "posted" | "failed" | "rejected" | "post_failed" | "made";

export type PostPlatform = "facebook" | "instagram" | "youtube";

export interface PlatformPost {
  id: string;
  url?: string;
  at: string;
}

export interface ReelQueueEntry {
  vertical: string;
  slug: string;
  title: string;
  url: string;
  status: ReelStatus;
  queuedAt: string;
  madeAt?: string;
  video?: string;
  error?: string;
  /** Failed builds so far. One is retried quietly; the second is `failed`. */
  attempts?: number;
  lastError?: string;
  buildingSince?: string;
  readyAt?: string;
  approvedAt?: string;
  postedAt?: string;
  /** How a reel marked posted by hand went out. */
  postedNote?: string;
  version?: number;
  reelDir?: string;
  /** sha256 of the video Keval is shown; posting checks it again. */
  videoHash?: string;
  cover?: string;
  caption?: string;
  /** Higgsfield credits the build cost. */
  credits?: number;
  report?: string;
  postIds?: Record<string, string>;
  /** Where the reel has gone out. A platform listed here is never posted to again. */
  posts?: Partial<Record<PostPlatform, PlatformPost>>;
  postProblem?: string;
  postAttempts?: number;
  /** Set only when the failed step is known to have published nothing. */
  postRetry?: boolean;
  postingPid?: number;
  postingAt?: string;
  /** What a released claim goes back to. */
  claimedFrom?: "approved" | "post_failed";
  /** Things that went wrong without stopping the post, such as a cover that was not set. */
  postNotes?: string[];
  /** Why a reel Keval sent back is being built again. */
  rebuild?: "wan" | "change";
  changeUsed?: boolean;
  wanUsed?: boolean;
  /** Built or failed, but the balance could not be read to check its spend. */
  auditPending?: boolean;
  auditPendingSince?: string;
  auditTries?: number;
  /** The video hash of the version that was sent back. */
  previousHash?: string;
  /** What Keval asked to be changed. Words for the build agent, never a path or a command. */
  changeNote?: string;
  /** Why the last rebuild was given up and the earlier video put back. */
  rebuildProblem?: string;
}

interface QueueEntry {
  slug: string;
  status: string;
  queuedAt: string;
  url: string;
}

export type EnqueueResult = { queued: true } | { queued: false; reason: string };

export function composeXPost(caption: string, url: string): string {
  return `${caption.trim()}\n\n${url}`;
}

const entryFile = (dir: string, slug: string): string => path.join(dir, `${slug}.json`);

async function readEntry<T extends QueueEntry>(dir: string, slug: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(entryFile(dir, slug), "utf-8")) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

const writeEntry = <T extends QueueEntry>(dir: string, entry: T): Promise<void> =>
  writeDurably(entryFile(dir, entry.slug), `${JSON.stringify(entry, null, 2)}\n`);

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
    url: storyUrl(story.siteUrl, story.vertical, story.slug),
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

const storyUrl = (siteUrl: string, vertical: string, slug: string): string =>
  `${siteUrl.replace(/\/+$/, "")}/${vertical}/${slug}`;

/**
 * Queues one reel for an approved story. Same rule as the X post: once per
 * story, ever, so an existing entry wins whatever state it is in.
 */
export async function enqueueReel(
  dir: string,
  story: { vertical: string; slug: string; title: string; siteUrl: string },
  now: Date = new Date()
): Promise<EnqueueResult> {
  const title = story.title.trim();
  if (!title) return { queued: false, reason: "no title" };

  await mkdir(dir, { recursive: true });
  if (await readEntry(dir, story.slug)) return { queued: false, reason: "already queued" };

  const entry: ReelQueueEntry = {
    vertical: story.vertical,
    slug: story.slug,
    title,
    url: storyUrl(story.siteUrl, story.vertical, story.slug),
    status: "pending",
    queuedAt: now.toISOString(),
  };
  await writeEntry(dir, entry);
  return { queued: true };
}

/** Every entry, oldest first. */
export async function listQueue<T extends QueueEntry>(dir: string): Promise<T[]> {
  const names = await readdir(dir).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return [] as string[];
    throw err;
  });
  const entries: (T | null)[] = await Promise.all(
    names.filter((n) => n.endsWith(".json")).map((n) => readEntry<T>(dir, n.replace(/\.json$/, "")))
  );
  return entries
    .filter((e): e is T => e !== null)
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

export const listXQueue = (dir: string): Promise<XQueueEntry[]> => listQueue<XQueueEntry>(dir);
export const listReelQueue = (dir: string): Promise<ReelQueueEntry[]> => listQueue<ReelQueueEntry>(dir);

async function dueEntries<T extends QueueEntry>(dir: string, isLive: (url: string) => Promise<boolean>): Promise<T[]> {
  const pending = (await listQueue<T>(dir)).filter((e) => e.status === "pending");
  const live = await Promise.all(pending.map((e) => isLive(e.url).catch(() => false)));
  return pending.filter((_, i) => live[i]);
}

/**
 * Pending posts whose story is reachable. A post that goes out before the
 * deploy finishes links to a 404 and X caches the missing preview card.
 */
export const dueXPosts = (dir: string, isLive: (url: string) => Promise<boolean>): Promise<XQueueEntry[]> =>
  dueEntries<XQueueEntry>(dir, isLive);

/** Pending reels whose story page is live: the reel is made from the published page. */
export const dueReels = (dir: string, isLive: (url: string) => Promise<boolean>): Promise<ReelQueueEntry[]> =>
  dueEntries<ReelQueueEntry>(dir, isLive);

/** Records how a post ended. Failures stay failed: a retry is a person's call,
 *  because the usual cause (X refused it) does not fix itself. */
export async function markXPost(
  dir: string,
  slug: string,
  outcome: { status: "posted"; postId: string } | { status: "failed"; error: string },
  now: Date = new Date()
): Promise<void> {
  const entry = await readEntry<XQueueEntry>(dir, slug);
  if (!entry) throw new Error(`not in the X queue: ${slug} (looked in ${dir})`);
  await writeEntry(
    dir,
    outcome.status === "posted"
      ? { ...entry, status: "posted", postId: outcome.postId, postedAt: now.toISOString(), error: undefined }
      : { ...entry, status: "failed", error: outcome.error }
  );
}

/** Records how a reel ended. `made` means the video exists and waits for review. */
export async function markReel(
  dir: string,
  slug: string,
  outcome: { status: "made"; video: string } | { status: "failed"; error: string },
  now: Date = new Date()
): Promise<void> {
  const entry = await readEntry<ReelQueueEntry>(dir, slug);
  if (!entry) throw new Error(`not in the reels queue: ${slug} (looked in ${dir})`);
  // The owner has answered these; a late `failed` must not reopen them to a rebuild or a second post.
  if (outcome.status === "failed" && ["posted", "posting", "approved", "rejected", "post_failed"].includes(entry.status)) {
    throw new Error(`${slug} is ${entry.status}, so it cannot be marked failed`);
  }
  if (outcome.status === "made" && ["posted", "posting", "post_failed"].includes(entry.status)) {
    throw new Error(`${slug} is ${entry.status}, so it cannot be marked made`);
  }
  await writeEntry(
    dir,
    outcome.status === "made"
      ? { ...entry, status: "made", video: outcome.video, madeAt: now.toISOString(), error: undefined }
      : { ...entry, status: "failed", error: outcome.error }
  );
}

type PublishedLookup = { data: Record<string, unknown> } | { reason: string };

async function findPublishedStory(contentRoot: string, vertical: string, slug: string): Promise<PublishedLookup> {
  const dir = path.join(contentRoot, vertical);
  const names = await readdir(dir).catch(() => [] as string[]);
  for (const name of names.filter((n) => n.endsWith(".md"))) {
    const { data } = matter(await readFile(path.join(dir, name), "utf-8"));
    if (data.slug !== slug && name.replace(/\.md$/, "") !== slug) continue;
    if (data.status !== "published") {
      return { reason: `${vertical}/${slug} is ${String(data.status)}, not published` };
    }
    return { data };
  }
  return { reason: `no story with slug ${slug} in ${dir}` };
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
  const found = await findPublishedStory(contentRoot, vertical, slug);
  if ("reason" in found) return { queued: false, reason: found.reason };
  const caption = typeof found.data.social_post === "string" ? found.data.social_post : "";
  const image = typeof found.data.hero_image === "string" ? found.data.hero_image : undefined;
  return enqueue(queueDir, { vertical, slug, caption, siteUrl, image });
}

export async function queuePublishedReel(
  contentRoot: string,
  queueDir: string,
  vertical: string,
  slug: string,
  siteUrl: string
): Promise<EnqueueResult> {
  const found = await findPublishedStory(contentRoot, vertical, slug);
  if ("reason" in found) return { queued: false, reason: found.reason };
  const title = typeof found.data.title === "string" ? found.data.title : "";
  return enqueueReel(queueDir, { vertical, slug, title, siteUrl });
}
