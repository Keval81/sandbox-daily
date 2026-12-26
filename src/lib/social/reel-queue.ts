import { createHash } from "node:crypto";
import { link, mkdir, readFile, rename, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { writeDurably } from "./durable";
import { listReelQueue, type PostPlatform, type ReelQueueEntry, type ReelStatus } from "./x-queue";

/** A build runs about half an hour; past this the run that held the lock is taken for dead. */
export const STALE_BUILD_MS = 3 * 60 * 60 * 1000;
/** Three uploads of 15 minutes each, with room to spare. */
export const STALE_POST_MS = 3 * 60 * 60 * 1000;
export const POST_PLATFORMS: readonly PostPlatform[] = ["facebook", "instagram", "youtube"];
const INTERRUPTED = "The poster stopped partway through. Check each platform before trying again.";
const MAX_FAILED_BUILDS = 2;
const STOPPED = "the build stopped without finishing (its run died or was killed)";
const NOT_HELD = { auditPending: undefined, auditPendingSince: undefined, auditTries: undefined };

export interface ReelBuild {
  reelDir: string;
  video: string;
  videoHash: string;
  cover: string;
  caption: string;
  credits: number;
  report: string;
  version: number;
}

interface BuildLock {
  pid: number;
  at: string;
  slug: string | null;
}

export interface ClaimOptions {
  isLive: (url: string) => Promise<boolean>;
  /** The long-lived run doing the build, so a dead run can be told from a slow one. */
  pid: number;
  now?: Date;
  pidAlive?: (pid: number) => boolean;
}

export type ClaimResult = { claimed: ReelQueueEntry; reason?: undefined } | { claimed: null; reason: string };

const REEL_SLUG = /^[a-z0-9-]{1,80}$/;

/** A queue rule said no, and trying again would say the same. The CLI exits 3 for it. */
export class ReelRefused extends Error {}

const sha256Of = async (file: string): Promise<string> => createHash("sha256").update(await readFile(file)).digest("hex");

function checkSlug(slug: string): void {
  if (!REEL_SLUG.test(slug)) throw new Error(`not a reel slug: ${JSON.stringify(slug)} (expected ${REEL_SLUG.source})`);
}

const entryFile = (dir: string, slug: string): string => path.join(dir, `${slug}.json`);
// In a subfolder: launchd watches the queue folder itself, and a lock made and removed there
// by a run that found nothing to do would start the next run, for ever.
const lockFile = (dir: string): string => path.join(dir, ".lock", "build.lock");
const missing = (err: unknown): boolean => (err as NodeJS.ErrnoException).code === "ENOENT";

async function readReel(dir: string, slug: string): Promise<ReelQueueEntry> {
  try {
    return JSON.parse(await readFile(entryFile(dir, slug), "utf-8")) as ReelQueueEntry;
  } catch (err) {
    if (missing(err)) throw new Error(`not in the reels queue: ${slug} (looked in ${dir})`);
    throw err;
  }
}

const writeReel = (dir: string, entry: ReelQueueEntry): Promise<void> => writeDurably(entryFile(dir, entry.slug), `${JSON.stringify(entry, null, 2)}\n`);

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function readLock(dir: string): Promise<BuildLock | "gone" | "unreadable"> {
  try {
    return JSON.parse(await readFile(lockFile(dir), "utf-8")) as BuildLock;
  } catch (err) {
    return missing(err) ? "gone" : "unreadable";
  }
}

async function takeLock(dir: string, lock: BuildLock): Promise<boolean> {
  await mkdir(path.dirname(lockFile(dir)), { recursive: true });
  try {
    await writeFile(lockFile(dir), JSON.stringify(lock), { flag: "wx" });
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw err;
  }
}

async function releaseLock(dir: string, slug?: string): Promise<void> {
  if (slug) {
    const lock = await readLock(dir);
    if (lock === "gone" || (lock !== "unreadable" && lock.slug !== slug)) return;
  }
  await unlink(lockFile(dir)).catch((err: unknown) => {
    if (!missing(err)) throw err;
  });
}

function afterFailedBuild(entry: ReelQueueEntry, reason: string, final = false): ReelQueueEntry {
  const attempts = (entry.attempts ?? 0) + 1;
  const rest = { ...entry, buildingSince: undefined, ...NOT_HELD };
  return attempts < MAX_FAILED_BUILDS && !final
    ? { ...rest, status: "pending", attempts, lastError: reason }
    : { ...rest, status: "failed", attempts, lastError: reason, error: reason };
}

/**
 * Takes the oldest pending reel whose page is live and marks it `building`.
 * One build at a time: the lock is held until `reelReady` or `reelBuildFailed`.
 * A build left behind by a dead run is first put through the failure path.
 */
export async function claimReel(dir: string, options: ClaimOptions): Promise<ClaimResult> {
  const now = options.now ?? new Date();
  const alive = options.pidAlive ?? processAlive;
  const mine: BuildLock = { pid: options.pid, at: now.toISOString(), slug: null };

  if (!(await takeLock(dir, mine))) {
    const held = await readLock(dir);
    if (held === "unreadable") return { claimed: null, reason: "another run is taking the build lock" };
    if (held !== "gone") {
      const stale = !alive(held.pid) || now.getTime() - new Date(held.at).getTime() > STALE_BUILD_MS;
      if (!stale) return { claimed: null, reason: held.slug ? `${held.slug} is building (run ${held.pid})` : `run ${held.pid} holds the build lock` };
      // Only one run wins the rename, so two runs cannot both take over a dead lock.
      const aside = `${lockFile(dir)}.stale-${options.pid}`;
      try {
        await rename(lockFile(dir), aside);
      } catch (err) {
        if (missing(err)) return { claimed: null, reason: "another run took over the dead build lock" };
        throw err;
      }
      await unlink(aside);
    }
    if (!(await takeLock(dir, mine))) return { claimed: null, reason: "another run holds the build lock" };
  }

  try {
    // We hold the only lock, so anything still `building` belongs to a run that is gone.
    const building = (await listReelQueue(dir)).filter((e) => e.status === "building");
    for (const left of building.filter((e) => !e.auditPending)) await writeReel(dir, afterFailedBuild(left, STOPPED));
    const held = building.find((e) => e.auditPending);
    if (held) {
      await releaseLock(dir);
      return { claimed: null, reason: `${held.slug} is waiting for its spend audit` };
    }
    for (const entry of (await listReelQueue(dir)).filter((e) => e.status === "pending")) {
      if (!(await options.isLive(entry.url).catch(() => false))) continue;
      const claimed: ReelQueueEntry = { ...entry, status: "building", buildingSince: now.toISOString() };
      await writeReel(dir, claimed);
      await writeFile(lockFile(dir), JSON.stringify({ ...mine, slug: entry.slug }));
      return { claimed };
    }
  } catch (err) {
    await releaseLock(dir);
    throw err;
  }
  await releaseLock(dir);
  return { claimed: null, reason: "nothing pending with a live page" };
}

async function building(dir: string, slug: string): Promise<ReelQueueEntry> {
  const entry = await readReel(dir, slug);
  if (entry.status !== "building") throw new Error(`${slug} is ${entry.status}, expected building`);
  return entry;
}

/** The build passed its checks. The hash is taken again here so `ready` always describes the file on disk. */
export async function reelReady(dir: string, slug: string, build: ReelBuild, now: Date = new Date()): Promise<void> {
  const entry = await building(dir, slug);
  const onDisk = await sha256Of(build.video);
  if (onDisk !== build.videoHash) {
    throw new Error(`${slug}: hash ${build.videoHash} does not match ${build.video} (${onDisk})`);
  }
  // A rebuild's report still says version 1, and Keval's answers are tied to the version number.
  const version = entry.version ?? build.version;
  // Counted here, not when it was ordered, so a rebuild that failed can be ordered again.
  const used = entry.rebuild === "wan" ? { wanUsed: true } : entry.rebuild === "change" ? { changeUsed: true } : {};
  await writeReel(dir, { ...entry, ...NOT_HELD, rebuild: undefined, previousHash: undefined, buildingSince: undefined, error: undefined, ...build, ...used, version, status: "ready", readyAt: now.toISOString() });
  await releaseLock(dir, slug);
}

/** One failed build is retried quietly on the next run; the second, or a `final` one, is `failed` and is a person's call. */
export async function reelBuildFailed(dir: string, slug: string, reason: string, final = false): Promise<ReelStatus> {
  const next = afterFailedBuild(await building(dir, slug), reason, final);
  await writeReel(dir, next);
  await releaseLock(dir, slug);
  return next.status;
}

/** Nothing was built (the balance could not be read), so the claim is undone without using up a try. */
export async function unclaimReel(dir: string, slug: string): Promise<void> {
  const entry = await building(dir, slug);
  await writeReel(dir, { ...entry, status: "pending", buildingSince: undefined });
  await releaseLock(dir, slug);
}

/** Not offered and not retried until the build job has audited its spend. */
export async function holdForAudit(dir: string, slug: string, now: Date = new Date()): Promise<void> {
  checkSlug(slug);
  const entry = await readReel(dir, slug);
  if (entry.status !== "building" && entry.status !== "failed") throw new Error(`${slug} is ${entry.status}, expected building or failed`);
  const held = { auditPending: true, auditPendingSince: entry.auditPendingSince ?? now.toISOString(), auditTries: (entry.auditTries ?? 0) + 1 };
  await writeReel(dir, { ...entry, ...held, status: "building", buildingSince: undefined, error: undefined });
  await releaseLock(dir, slug);
}

const MOVES: Partial<Record<ReelStatus, ReelStatus[]>> = {
  ready: ["approved", "rejected"],
  approved: ["posted", "post_failed"],
};

/** Keval's answer and the posting result. `posted` has no way out, so a reel cannot post twice. */
export async function moveReel(
  dir: string,
  slug: string,
  to: "approved" | "rejected" | "posted" | "post_failed",
  patch: { postIds?: Record<string, string>; error?: string } = {},
  now: Date = new Date()
): Promise<void> {
  checkSlug(slug);
  const entry = await readReel(dir, slug);
  if (!MOVES[entry.status]?.includes(to)) throw new Error(`${slug} is ${entry.status} and cannot become ${to}`);
  if (to === "approved") {
    if (!entry.video) throw new Error(`${slug} has no video to approve`);
    if ((await sha256Of(entry.video)) !== entry.videoHash) throw new ReelRefused(`${slug}: ${entry.video} is not the video that was reviewed`);
  }
  const stamp = to === "approved" ? { approvedAt: now.toISOString() } : to === "posted" ? { postedAt: now.toISOString() } : {};
  await writeReel(dir, { ...entry, ...patch, ...stamp, status: to });
}

/** Sends a reel back to be built again as the next version. One change and one Wan pass per reel. */
export async function requeueReel(dir: string, slug: string, why: "wan" | "change"): Promise<void> {
  checkSlug(slug);
  const entry = await readReel(dir, slug);
  if (entry.status !== "ready") throw new Error(`${slug} is ${entry.status}, expected ready`);
  const used = why === "wan" ? "wanUsed" : "changeUsed";
  if (entry[used]) throw new ReelRefused(`${slug} has already had its ${why === "wan" ? "Wan pass" : "change"}`);
  await writeReel(dir, {
    ...entry,
    status: "pending",
    version: (entry.version ?? 1) + 1,
    attempts: undefined,
    lastError: undefined,
    error: undefined,
    readyAt: undefined,
    rebuildProblem: undefined,
    rebuild: why,
    previousHash: entry.videoHash,
  });
}

/**
 * A rebuild that failed must not cost Keval the reel he had: that video is `ready` again. It keeps the rebuild's
 * version number, because the earlier one is already answered and this one has never been sent. The build job puts
 * the earlier files back first; nothing is offered unless the video on disk is the one he was shown.
 */
export async function restoreReel(dir: string, slug: string, problem: string,
  now: Date = new Date(),
  spent: { credits?: number; wanUsed?: boolean } = {}
): Promise<void> {
  checkSlug(slug);
  const entry = await readReel(dir, slug);
  if (entry.approvedAt || entry.postedAt) throw new Error(`${slug} has already been approved, so it is not given back`);
  if (!entry.rebuild || !entry.previousHash || !entry.video) throw new Error(`${slug} is not a rebuild, so there is no earlier version to give back`);
  if (entry.status === "pending" && !entry.attempts) throw new Error(`${slug} is pending with no failed try`);
  if (entry.status !== "failed" && entry.status !== "pending") throw new Error(`${slug} is ${entry.status}, expected a failed rebuild`);
  const onDisk = await sha256Of(entry.video);
  if (onDisk !== entry.previousHash) throw new Error(`${slug}: ${entry.video} is not the video that was sent back`);
  await writeReel(dir, {
    ...entry,
    status: "ready",
    videoHash: entry.previousHash,
    readyAt: now.toISOString(),
    rebuildProblem: problem,
    ...(spent.credits === undefined ? {} : { credits: spent.credits }),
    // Only ever closes the order: a paid clip that can be reused leaves it open.
    ...(spent.wanUsed ? { wanUsed: true } : {}),
    rebuild: undefined,
    previousHash: undefined,
    changeNote: undefined,
    attempts: undefined,
    lastError: undefined,
    error: undefined,
  });
}

const TEXT_LIMITS = { caption: 2200, changeNote: 500, rebuildProblem: 300, postedNote: 300, postProblem: 300, postNote: 300 } as const;

function checkedText(slug: string, field: keyof typeof TEXT_LIMITS, text: string, name: string = field): string {
  const value = text.trim();
  const length = [...value].length;
  if (length === 0) throw new ReelRefused(`${slug}: ${name} is empty`);
  if (length > TEXT_LIMITS[field]) throw new ReelRefused(`${slug}: ${name} is ${length} characters, the limit is ${TEXT_LIMITS[field]}`);
  return value;
}

/**
 * An answer that could not be applied would otherwise vanish: the database takes one per version. The same reel is
 * offered again as the next version, under the hash of the file that is on disk now.
 */
export async function reofferReel(dir: string, slug: string, version: number, problem: string, now: Date = new Date()): Promise<void> {
  checkSlug(slug);
  const sentence = checkedText(slug, "rebuildProblem", problem, "problem");
  const entry = await readReel(dir, slug);
  if (entry.status !== "ready") throw new Error(`${slug} is ${entry.status}, expected ready`);
  const current = entry.version ?? 1;
  if (current !== version) throw new Error(`${slug} is at version ${current}, expected ${version}`);
  if (!entry.video) throw new Error(`${slug} has no video to offer again`);
  await writeReel(dir, { ...entry, version: current + 1, videoHash: await sha256Of(entry.video), readyAt: now.toISOString(), rebuildProblem: sentence });
}

/** A reel that went out by hand. `posted` has no way out, so it is never offered, built or posted again. */
export async function markReelPosted(dir: string, slug: string, note?: string, now: Date = new Date(), pidAlive: (pid: number) => boolean = processAlive): Promise<void> {
  checkSlug(slug);
  if (!(await takePostLock(dir, process.pid, pidAlive))) throw new Error(`${slug}: another run is using the queue, try again in a moment`);
  try {
    await markPostedByHand(dir, slug, note, now);
  } finally {
    await releasePostLock(dir);
  }
}

async function markPostedByHand(dir: string, slug: string, note: string | undefined, now: Date): Promise<void> {
  const postedNote = note === undefined ? undefined : checkedText(slug, "postedNote", note, "note");
  const entry = await readReel(dir, slug);
  if (entry.status !== "ready" && entry.status !== "approved" && entry.status !== "post_failed") {
    throw new Error(`${slug} is ${entry.status}, expected ready, approved or post_failed`);
  }
  await writeReel(dir, { ...entry, status: "posted", postedAt: now.toISOString(), postedNote, postRetry: undefined, postProblem: undefined });
  await removeUploadCopies(dir, slug);
}

/** Keval's edited caption or change note, stored while the reel still waits for the answer. */
export async function setReelText(dir: string, slug: string, field: "caption" | "changeNote", text: string): Promise<void> {
  checkSlug(slug);
  const value = checkedText(slug, field, text);
  const entry = await readReel(dir, slug);
  if (entry.status !== "ready") throw new Error(`${slug} is ${entry.status}, expected ready`);
  await writeReel(dir, { ...entry, [field]: value });
}

const postLockFile = (dir: string): string => path.join(dir, ".lock", "post.lock");

// The reel job uploads copies it keeps here (reel-agent/src/post.ts).
const removeUploadCopies = (dir: string, slug: string): Promise<void> => rm(path.join(dir, ".job", "post", slug), { recursive: true, force: true });

async function releasePostLock(dir: string): Promise<void> {
  await unlink(postLockFile(dir)).catch((err: unknown) => {
    if (!missing(err)) throw err;
  });
}

async function lockAbandoned(file: string, alive: (pid: number) => boolean): Promise<boolean> {
  try {
    const pid = Number(await readFile(file, "utf-8"));
    if (pid > 0) return !alive(pid);
    // Empty while another run is writing it; left empty, its run died.
    return Date.now() - (await stat(file)).mtimeMs > 60_000;
  } catch (err) {
    if (missing(err)) return true;
    throw err;
  }
}

/** Two runs reading the queue at once could both claim, and the reel would go out twice. */
async function takePostLock(dir: string, pid: number, alive: (pid: number) => boolean): Promise<boolean> {
  const file = postLockFile(dir);
  await mkdir(path.dirname(file), { recursive: true });
  const take = async (): Promise<boolean> => {
    try {
      await writeFile(file, String(pid), { flag: "wx" });
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw err;
    }
  };
  if (await take()) return true;
  if (!(await lockAbandoned(file, alive))) return false;
  const aside = `${file}.stale-${pid}`;
  try {
    await rename(file, aside);
    // Another run may have replaced the dead lock first, in which case this is theirs and goes back.
    const theirs = !(await lockAbandoned(aside, alive));
    if (theirs) await link(aside, file);
    await unlink(aside);
    if (theirs) return false;
  } catch (err) {
    if (!missing(err) && (err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
  }
  return take();
}

function failedPost(entry: ReelQueueEntry, problem: string, retry: boolean): ReelQueueEntry {
  return {
    ...entry,
    status: "post_failed",
    postProblem: problem,
    postAttempts: (entry.postAttempts ?? 0) + 1,
    postRetry: retry || undefined,
    postingPid: undefined,
    postingAt: undefined,
    claimedFrom: undefined,
  };
}

const approvedFirst = (a: ReelQueueEntry, b: ReelQueueEntry): number => (a.approvedAt ?? a.queuedAt).localeCompare(b.approvedAt ?? b.queuedAt);

/**
 * Takes the reel approved longest ago and marks it `posting`. One at a time. A reel left `posting` by a run that is
 * gone is failed rather than taken again, because a publish may have gone out with nothing recorded.
 */
export async function claimPost(dir: string, options: { pid: number; now?: Date; pidAlive?: (pid: number) => boolean }): Promise<ReelQueueEntry | null> {
  const now = options.now ?? new Date();
  const alive = options.pidAlive ?? processAlive;
  if (!(await takePostLock(dir, options.pid, alive))) return null;
  try {
    let busy = false;
    for (const entry of (await listReelQueue(dir)).filter((e) => e.status === "posting")) {
      const running = entry.postingPid !== undefined && alive(entry.postingPid) && now.getTime() - new Date(entry.postingAt ?? 0).getTime() <= STALE_POST_MS;
      if (running) busy = true;
      else {
        await writeReel(dir, failedPost(entry, INTERRUPTED, false));
        await removeUploadCopies(dir, entry.slug);
      }
    }
    if (busy) return null;

    const [next] = (await listReelQueue(dir)).filter((e) => e.status === "approved" || (e.status === "post_failed" && e.postRetry === true)).sort(approvedFirst);
    if (!next) return null;
    const onDisk = next.video ? await sha256Of(next.video).catch(() => null) : null;
    if (onDisk === null || onDisk !== next.videoHash) {
      await writeReel(dir, failedPost(next, "The video file is missing or is not the one you approved, so it was not posted.", false));
      return null;
    }
    const claimed: ReelQueueEntry = { ...next, status: "posting", postingPid: options.pid, postingAt: now.toISOString(), postRetry: undefined, claimedFrom: next.status === "approved" ? "approved" : "post_failed" };
    await writeReel(dir, claimed);
    return claimed;
  } finally {
    await releasePostLock(dir);
  }
}

async function posting(dir: string, slug: string): Promise<ReelQueueEntry> {
  checkSlug(slug);
  const entry = await readReel(dir, slug);
  if (entry.status !== "posting") throw new ReelRefused(`${slug} is ${entry.status}, expected posting`);
  return entry;
}

export async function recordPost(dir: string, slug: string, platform: PostPlatform, posted: { id: string; url?: string }, now: Date = new Date()): Promise<void> {
  const entry = await posting(dir, slug);
  if (typeof posted.id !== "string" || !posted.id.trim()) throw new ReelRefused(`${slug}: ${platform} returned no id to record`);
  if (entry.posts?.[platform]) throw new ReelRefused(`${slug} already has a ${platform} post (${entry.posts[platform].id}), which is never overwritten`);
  const url = typeof posted.url === "string" ? { url: posted.url } : {};
  await writeReel(dir, { ...entry, posts: { ...entry.posts, [platform]: { id: posted.id, ...url, at: now.toISOString() } } });
}

export async function markPostDone(dir: string, slug: string, now: Date = new Date()): Promise<void> {
  const entry = await posting(dir, slug);
  const left = POST_PLATFORMS.filter((platform) => !entry.posts?.[platform]);
  if (left.length > 0) throw new ReelRefused(`${slug} has not been posted to ${left.join(", ")}`);
  await writeReel(dir, { ...entry, status: "posted", postedAt: now.toISOString(), postProblem: undefined, postRetry: undefined, postingPid: undefined, postingAt: undefined, claimedFrom: undefined });
}

/** Gives a claim back with nothing changed, for a run that decided not to send anything more just now. */
export async function releasePost(dir: string, slug: string): Promise<void> {
  const entry = await posting(dir, slug);
  const back = entry.claimedFrom === "post_failed" ? { status: "post_failed" as const, postRetry: true } : { status: "approved" as const };
  await writeReel(dir, { ...entry, ...back, postingPid: undefined, postingAt: undefined, claimedFrom: undefined });
}

export async function addPostNote(dir: string, slug: string, note: string): Promise<void> {
  const entry = await posting(dir, slug);
  await writeReel(dir, { ...entry, postNotes: [...(entry.postNotes ?? []), checkedText(slug, "postNote", note, "note")] });
}

/** `retry` is for a caller that knows the failed step published nothing. */
export async function markPostFailed(dir: string, slug: string, reason: string, retry = false): Promise<void> {
  const entry = await posting(dir, slug);
  await writeReel(dir, failedPost(entry, checkedText(slug, "postProblem", reason, "reason"), retry));
}
