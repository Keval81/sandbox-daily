import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { enqueueReel, listReelQueue } from "./x-queue";
import { reelPreview } from "./reel-preview";
import { claimReel, moveReel, reelBuildFailed, reelReady, requeueReel, restoreReel, setReelText, holdForAudit, markReelPosted, reofferReel, ReelRefused, STALE_BUILD_MS, type ReelBuild } from "./reel-queue";

const queueDir = () => mkdtemp(path.join(tmpdir(), "sd-reelqueue-"));
const story = (slug: string) => ({ vertical: "news", slug, title: `Title of ${slug}`, siteUrl: "https://sandboxdaily.online" });
const live = async () => true;
const T0 = new Date("2026-12-23T09:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);
const alive = () => true;
const dead = () => false;

const entryOf = async (dir: string, slug: string) => (await listReelQueue(dir)).find((e) => e.slug === slug)!;
const hasLock = async (dir: string) => existsSync(path.join(dir, ".lock", "build.lock"));

async function builtReel(dir: string, slug: string): Promise<ReelBuild> {
  const reelDir = path.join(dir, slug);
  await mkdir(reelDir, { recursive: true });
  await writeFile(path.join(reelDir, "reel.mp4"), `video of ${slug}`);
  return {
    reelDir,
    video: path.join(reelDir, "reel.mp4"),
    videoHash: createHash("sha256").update(`video of ${slug}`).digest("hex"),
    cover: path.join(reelDir, "cover.jpg"),
    caption: "A caption.\n\nhttps://sandboxdaily.online/news/a",
    credits: 4,
    report: path.join(reelDir, "report.json"),
    version: 1,
  };
}

test("claiming takes the oldest pending reel and marks it building", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("second"), new Date("2026-12-22T10:00:00Z"));
  await enqueueReel(dir, story("first"), new Date("2026-12-21T10:00:00Z"));

  const result = await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  assert.equal(result.claimed?.slug, "first");
  const entry = await entryOf(dir, "first");
  assert.equal(entry.status, "building");
  assert.equal(entry.buildingSince, T0.toISOString());
  assert.equal((await entryOf(dir, "second")).status, "pending");
});

test("a second run while one reel is building claims nothing", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"), new Date("2026-12-21T10:00:00Z"));
  await enqueueReel(dir, story("b"), new Date("2026-12-22T10:00:00Z"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  const second = await claimReel(dir, { isLive: live, pid: 200, now: later(60_000), pidAlive: alive });

  assert.equal(second.claimed, null);
  assert.match(second.reason ?? "", /a is building/);
  assert.equal((await entryOf(dir, "b")).status, "pending");
});

test("two runs at the same moment never claim the same reel", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("only"));

  const results = await Promise.all([1, 2, 3, 4].map((pid) => claimReel(dir, { isLive: live, pid, now: T0, pidAlive: alive })));

  assert.equal(results.filter((r) => r.claimed).length, 1);
});

test("a reel whose page is not live yet is not claimed, and the lock is let go", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("not-yet"));

  const result = await claimReel(dir, { isLive: async () => false, pid: 100, now: T0, pidAlive: alive });

  assert.equal(result.claimed, null);
  assert.match(result.reason ?? "", /nothing pending/);
  assert.equal(await hasLock(dir), false);
});

test("a run that finds nothing to do changes nothing in the queue folder itself", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("not-yet"));
  await claimReel(dir, { isLive: async () => false, pid: 100, now: T0, pidAlive: alive });
  const before = await readdir(dir);

  await claimReel(dir, { isLive: async () => false, pid: 101, now: later(60_000), pidAlive: alive });

  assert.deepEqual(await readdir(dir), before);
  assert.deepEqual(before.sort(), [".lock", "not-yet.json"]);
});

test("a finished build becomes ready and records where the reel is, its caption, cost and hash", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  const build = await builtReel(dir, "a");

  await reelReady(dir, "a", build, later(1_800_000));

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "ready");
  assert.equal(entry.reelDir, build.reelDir);
  assert.equal(entry.video, build.video);
  assert.equal(entry.videoHash, build.videoHash);
  assert.equal(entry.cover, build.cover);
  assert.equal(entry.caption, build.caption);
  assert.equal(entry.credits, 4);
  assert.equal(entry.report, build.report);
  assert.equal(entry.version, 1);
  assert.equal(entry.readyAt, later(1_800_000).toISOString());
  assert.equal(entry.buildingSince, undefined);
  assert.equal(await hasLock(dir), false);
});

test("a reel is not ready when the hash does not match the video on disk", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  const build = await builtReel(dir, "a");

  await assert.rejects(reelReady(dir, "a", { ...build, videoHash: "0".repeat(64) }), /hash .* does not match/);
  assert.equal((await entryOf(dir, "a")).status, "building");
});

test("only a building reel can become ready", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));

  await assert.rejects(reelReady(dir, "a", await builtReel(dir, "a")), /a is pending, expected building/);
});

test("the first failed build goes back to pending quietly, keeping the reason", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  const status = await reelBuildFailed(dir, "a", "check failed: length");

  assert.equal(status, "pending");
  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "pending");
  assert.equal(entry.attempts, 1);
  assert.equal(entry.lastError, "check failed: length");
  assert.equal(entry.error, undefined);
  assert.equal(await hasLock(dir), false);
});

test("the second failed build is failed for good, with the reason", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelBuildFailed(dir, "a", "first reason");
  const retry = await claimReel(dir, { isLive: live, pid: 101, now: later(900_000), pidAlive: alive });
  assert.equal(retry.claimed?.attempts, 1);
  assert.equal(retry.claimed?.lastError, "first reason");

  const status = await reelBuildFailed(dir, "a", "second reason");

  assert.equal(status, "failed");
  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "failed");
  assert.equal(entry.attempts, 2);
  assert.equal(entry.error, "second reason");
  const next = await claimReel(dir, { isLive: live, pid: 102, now: later(1_800_000), pidAlive: alive });
  assert.equal(next.claimed, null);
});

test("a build whose process died is recovered on the next run and counts as one failed try", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  const result = await claimReel(dir, { isLive: live, pid: 200, now: later(900_000), pidAlive: dead });

  assert.equal(result.claimed?.slug, "a");
  assert.equal(result.claimed?.attempts, 1);
  assert.match(result.claimed?.lastError ?? "", /stopped without finishing/);
  assert.equal((await entryOf(dir, "a")).status, "building");
});

test("a build older than the stale limit is recovered even when its process id is still in use", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelBuildFailed(dir, "a", "first");
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  const result = await claimReel(dir, { isLive: live, pid: 200, now: later(STALE_BUILD_MS + 1), pidAlive: alive });

  assert.equal(result.claimed, null);
  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "failed");
  assert.match(entry.error ?? "", /stopped without finishing/);
});

test("a building entry with no lock at all is recovered too", async () => {
  const dir = await queueDir();
  await writeFile(
    path.join(dir, "orphan.json"),
    JSON.stringify({ vertical: "news", slug: "orphan", title: "T", url: "u", status: "building", queuedAt: "2026-12-20T10:00:00Z", buildingSince: "2026-12-20T11:00:00Z" })
  );

  const result = await claimReel(dir, { isLive: live, pid: 200, now: T0, pidAlive: alive });

  assert.equal(result.claimed?.slug, "orphan");
  assert.equal(result.claimed?.attempts, 1);
});

test("entries written before the new states still read, and are never claimed", async () => {
  const dir = await queueDir();
  const old = { vertical: "tech", slug: "old", title: "Old", url: "u", status: "made", queuedAt: "2026-12-15T15:06:53.129Z", video: "/x/reel.mp4", madeAt: "2026-12-15T15:24:14.378Z" };
  await writeFile(path.join(dir, "old.json"), JSON.stringify(old));

  const result = await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  assert.equal(result.claimed, null);
  assert.deepEqual(JSON.parse(await readFile(path.join(dir, "old.json"), "utf-8")), old);
  assert.equal((await listReelQueue(dir))[0].status, "made");
});

test("a ready reel can be approved then posted, and a posted reel can never move again", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelReady(dir, "a", await builtReel(dir, "a"));

  await moveReel(dir, "a", "approved");
  await moveReel(dir, "a", "posted", { postIds: { facebook: "1", instagram: "2" } }, later(5_000));

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "posted");
  assert.deepEqual(entry.postIds, { facebook: "1", instagram: "2" });
  assert.equal(entry.postedAt, later(5_000).toISOString());
  await assert.rejects(moveReel(dir, "a", "approved"), /a is posted and cannot become approved/);
  await assert.rejects(moveReel(dir, "a", "posted"), /a is posted and cannot become posted/);
});

test("a reel that was never approved cannot be posted", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelReady(dir, "a", await builtReel(dir, "a"));

  await assert.rejects(moveReel(dir, "a", "posted"), /a is ready and cannot become posted/);
});

test("a ready reel can be rejected, and a failed post keeps its reason", async () => {
  const dir = await queueDir();
  for (const slug of ["no", "broke"]) {
    await enqueueReel(dir, story(slug));
    await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
    await reelReady(dir, slug, await builtReel(dir, slug));
  }

  await moveReel(dir, "no", "rejected");
  await moveReel(dir, "broke", "approved");
  await moveReel(dir, "broke", "post_failed", { error: "Instagram refused the upload" });

  assert.equal((await entryOf(dir, "no")).status, "rejected");
  const broke = await entryOf(dir, "broke");
  assert.equal(broke.status, "post_failed");
  assert.equal(broke.error, "Instagram refused the upload");
});

test("moving a reel that is not in the queue says where it looked", async () => {
  const dir = await queueDir();

  await assert.rejects(moveReel(dir, "ghost", "approved"), /not in the reels queue: ghost/);
});

async function readyReel(dir: string, slug: string): Promise<ReelBuild> {
  await enqueueReel(dir, story(slug));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  const build = await builtReel(dir, slug);
  await reelReady(dir, slug, build);
  return build;
}

test("a reel sent back for a change is pending again as the next version", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelBuildFailed(dir, "a", "first try");
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  const build = await builtReel(dir, "a");
  await reelReady(dir, "a", build);

  await requeueReel(dir, "a", "change");

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "pending");
  assert.equal(entry.version, 2);
  assert.equal(entry.rebuild, "change");
  assert.equal(entry.changeUsed, undefined, "used only once the rebuild succeeds");
  assert.equal(entry.wanUsed, undefined);
  assert.equal(entry.previousHash, build.videoHash);
  assert.equal(entry.attempts, undefined);
  assert.equal(entry.lastError, undefined);
  assert.equal(entry.readyAt, undefined);
});

test("a rebuilt reel keeps the queue's version even when the build reports the old one", async () => {
  const dir = await queueDir();
  const build = await readyReel(dir, "a");
  await requeueReel(dir, "a", "wan");
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });

  await reelReady(dir, "a", build);

  const entry = await entryOf(dir, "a");
  assert.equal(entry.version, 2);
  assert.equal(entry.wanUsed, true);
  assert.equal(entry.rebuild, undefined);
});

test("a reel can have one change and one Wan pass, never two of either", async () => {
  const dir = await queueDir();
  const build = await readyReel(dir, "a");
  const rebuild = async (why: "wan" | "change") => {
    await requeueReel(dir, "a", why);
    await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
    await reelReady(dir, "a", build);
  };

  await rebuild("change");
  await assert.rejects(requeueReel(dir, "a", "change"), /a has already had its change/);
  await rebuild("wan");
  await assert.rejects(requeueReel(dir, "a", "wan"), /a has already had its Wan pass/);

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "ready");
  assert.equal(entry.version, 3);
  assert.equal(entry.changeUsed, true);
});

test("only a ready reel can be sent back", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("waiting"));
  await assert.rejects(requeueReel(dir, "waiting", "change"), /waiting is pending, expected ready/);
  for (const status of ["building", "approved", "posted", "failed", "rejected", "post_failed", "made"]) {
    await writeFile(path.join(dir, "x.json"), JSON.stringify({ slug: "x", status, queuedAt: T0.toISOString() }));
    await assert.rejects(requeueReel(dir, "x", "wan"), new RegExp(`x is ${status}, expected ready`));
  }
});

test("a slug that could leave the queue folder is refused before any file is read", async () => {
  const dir = await queueDir();
  for (const slug of ["../a", "a/b", "UPPER", "", "a".repeat(81)]) {
    await assert.rejects(requeueReel(dir, slug, "change"), /not a reel slug/);
    await assert.rejects(moveReel(dir, slug, "approved"), /not a reel slug/);
  }
});

for (const [field, limit] of [["caption", 2200], ["changeNote", 500]] as const) {
  test(`${field} of exactly ${limit} characters is stored, and one more is refused`, async () => {
    const dir = await queueDir();
    await readyReel(dir, "a");
    // Emoji are two UTF-16 units each; the limit counts characters, as the database does.
    const full = "\u{1F600}".repeat(limit);

    await setReelText(dir, "a", field, `  ${full}\n`);
    assert.equal((await entryOf(dir, "a"))[field], full);

    await assert.rejects(setReelText(dir, "a", field, `${full}x`), new RegExp(`${field} is ${limit + 1} characters, the limit is ${limit}`));
    assert.equal((await entryOf(dir, "a"))[field], full);
  });
}

test("empty text is refused and leaves the entry as it was", async () => {
  const dir = await queueDir();
  const build = await readyReel(dir, "a");

  await assert.rejects(setReelText(dir, "a", "caption", " \n\t "), /caption is empty/);

  assert.equal((await entryOf(dir, "a")).caption, build.caption);
});

test("text is only stored on a ready reel", async () => {
  const dir = await queueDir();
  for (const status of ["pending", "building", "approved", "posted", "failed", "rejected", "post_failed", "made"]) {
    await writeFile(path.join(dir, "x.json"), JSON.stringify({ slug: "x", status, queuedAt: T0.toISOString() }));
    await assert.rejects(setReelText(dir, "x", "changeNote", "shorter"), new RegExp(`x is ${status}, expected ready`));
  }
  await assert.rejects(setReelText(dir, "../x", "caption", "hi"), /not a reel slug/);
});

async function failedRebuild(dir: string, why: "wan" | "change") {
  const build = await readyReel(dir, "a");
  await requeueReel(dir, "a", why);
  for (const reason of ["first try", "second try"]) {
    await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
    await reelBuildFailed(dir, "a", reason);
  }
  return build;
}

test("a rebuild that failed for good is given back with the earlier video, under the new version number", async () => {
  const dir = await queueDir();
  const build = await failedRebuild(dir, "wan");

  await restoreReel(dir, "a", "The Wan pass did not run: no balance", T0);

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "ready");
  assert.equal(entry.version, 2, "version 1 has been answered; 2 has never been sent");
  assert.equal(entry.videoHash, build.videoHash);
  assert.equal(entry.report, build.report);
  assert.equal(entry.caption, build.caption);
  assert.equal(entry.credits, build.credits);
  assert.equal(entry.readyAt, T0.toISOString());
  assert.equal(entry.rebuildProblem, "The Wan pass did not run: no balance");
  for (const gone of ["rebuild", "previousHash", "attempts", "lastError", "error", "wanUsed", "changeUsed"] as const) {
    assert.equal(entry[gone], undefined, gone);
  }
  await requeueReel(dir, "a", "wan");
  assert.equal((await entryOf(dir, "a")).rebuildProblem, undefined);
});

test("a rebuild refused on its first try can be given back without waiting for the retry", async () => {
  const dir = await queueDir();
  await readyReel(dir, "a");
  await requeueReel(dir, "a", "change");
  await assert.rejects(restoreReel(dir, "a", "why"), /a is pending with no failed try/);
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelBuildFailed(dir, "a", "refused");

  await restoreReel(dir, "a", "The change could not be made: refused");

  assert.equal((await entryOf(dir, "a")).status, "ready");
});

test("a reel is not given back when the video on disk is not the earlier one", async () => {
  const dir = await queueDir();
  const build = await failedRebuild(dir, "change");
  await writeFile(build.video, "half of a new video");

  await assert.rejects(restoreReel(dir, "a", "why"), /is not the video that was sent back/);

  assert.equal((await entryOf(dir, "a")).status, "failed");
});

test("only a failed rebuild can be given back", async () => {
  const dir = await queueDir();
  await readyReel(dir, "a");
  await assert.rejects(restoreReel(dir, "a", "why"), /a is not a rebuild/);
  await requeueReel(dir, "a", "wan");
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await assert.rejects(restoreReel(dir, "a", "why"), /a is building/);
  await assert.rejects(restoreReel(dir, "../a", "why"), /not a reel slug/);
});

test("a restored reel previews under its new number, and a later rebuild moves on from it", async () => {
  const dir = await queueDir();
  const build = await failedRebuild(dir, "change");
  await restoreReel(dir, "a", "why");
  const preview = (version: string) => reelPreview(dir, { method: "GET", slug: "a", version, part: "video", range: null });
  assert.equal(await (await preview("2")).text(), "video of a");
  assert.equal((await preview("1")).status, 404);

  await requeueReel(dir, "a", "change");
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelReady(dir, "a", build);

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "ready");
  assert.equal(entry.version, 3);
  assert.equal(entry.changeUsed, true);
});

test("a successful rebuild forgets the order, so nothing can give the old video back later", async () => {
  const dir = await queueDir();
  const build = await readyReel(dir, "a");
  await requeueReel(dir, "a", "change");
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await reelReady(dir, "a", build);
  const entry = await entryOf(dir, "a");
  assert.equal(entry.rebuild, undefined);
  assert.equal(entry.previousHash, undefined);
  assert.equal(entry.changeUsed, true);
});

test("a restored reel carries what the rebuild spent, and a lost Wan pass cannot be ordered again", async () => {
  const dir = await queueDir();
  await failedRebuild(dir, "wan");
  await restoreReel(dir, "a", "why", T0, { credits: 19, wanUsed: true });
  const entry = await entryOf(dir, "a");
  assert.equal(entry.credits, 19);
  assert.equal(entry.wanUsed, true);
});

test("an approved or posted reel is never given back", async () => {
  for (const stamp of ["approvedAt", "postedAt"]) {
    const dir = await queueDir();
    await failedRebuild(dir, "change");
    const file = path.join(dir, "a.json");
    await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, "utf-8")), [stamp]: T0.toISOString() }));
    await assert.rejects(restoreReel(dir, "a", "why"), /a has already been approved/);
  }
});

test("a reel held for audit is not failed by the next claim, and nothing else is claimed", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"), T0);
  await enqueueReel(dir, story("b"), later(1000));
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await holdForAudit(dir, "a");
  const claim = await claimReel(dir, { isLive: live, pid: 101, now: later(2000), pidAlive: dead });
  assert.equal(claim.claimed, null);
  assert.match(claim.reason ?? "", /a is waiting for its spend audit/);
  assert.equal((await entryOf(dir, "a")).status, "building");
  await reelBuildFailed(dir, "a", "why");
  assert.equal((await entryOf(dir, "a")).auditPending, undefined);
});

test("a held audit records when it began and how often it has failed, and forgets both when it ends", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, story("a"), T0);
  await claimReel(dir, { isLive: live, pid: 100, now: T0, pidAlive: alive });
  await holdForAudit(dir, "a", T0);
  await holdForAudit(dir, "a", later(60_000));
  const held = await entryOf(dir, "a");
  assert.equal(held.auditPendingSince, T0.toISOString());
  assert.equal(held.auditTries, 2);
  await reelBuildFailed(dir, "a", "why");
  const after = await entryOf(dir, "a");
  assert.equal(after.auditPendingSince, undefined);
  assert.equal(after.auditTries, undefined);
});

test("approval is refused when the video on disk is not the one in the entry", async () => {
  const dir = await queueDir();
  const build = await readyReel(dir, "a");
  await writeFile(build.video, "replaced by hand");

  await assert.rejects(moveReel(dir, "a", "approved"), (err: Error) => err instanceof ReelRefused && /not the video/.test(err.message));
  assert.equal((await entryOf(dir, "a")).status, "ready");
});

test("an unapplied answer offers the same reel again as the next version, with the hash of the file now", async () => {
  const dir = await queueDir();
  const build = await readyReel(dir, "a");
  await writeFile(build.video, "replaced by hand");

  await reofferReel(dir, "a", 1, "Your answer was not applied: x. Please answer again.", later(9_000));

  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "ready");
  assert.equal(entry.version, 2);
  assert.equal(entry.videoHash, createHash("sha256").update("replaced by hand").digest("hex"));
  assert.equal(entry.rebuildProblem, "Your answer was not applied: x. Please answer again.");
  assert.equal(entry.readyAt, later(9_000).toISOString());
  assert.deepEqual([entry.video, entry.report, entry.caption, entry.credits], [build.video, build.report, build.caption, build.credits]);
});

test("only the ready version that was answered is offered again, with a sentence of 1 to 300 characters", async () => {
  const dir = await queueDir();
  await readyReel(dir, "a");

  await assert.rejects(reofferReel(dir, "a", 2, "why"), /a is at version 1, expected 2/);
  await assert.rejects(reofferReel(dir, "a", 1, "  "), /problem is empty/);
  await assert.rejects(reofferReel(dir, "a", 1, "x".repeat(301)), /301 characters/);
  for (const to of ["approved", "rejected", "posted"]) {
    await writeFile(path.join(dir, "b.json"), JSON.stringify({ slug: "b", status: to, queuedAt: T0.toISOString(), version: 1 }));
    await assert.rejects(reofferReel(dir, "b", 1, "why"), new RegExp(`b is ${to}`));
  }
  assert.equal((await entryOf(dir, "a")).version, 1);
});

for (const from of ["ready", "approved"]) {
  test(`a ${from} reel can be marked posted by hand, and is never claimed again`, async () => {
    const dir = await queueDir();
    await readyReel(dir, "a");
    if (from === "approved") await moveReel(dir, "a", "approved");

    await markReelPosted(dir, "a", "Posted by hand", later(5_000));

    const entry = await entryOf(dir, "a");
    assert.equal(entry.status, "posted");
    assert.equal(entry.postedAt, later(5_000).toISOString());
    assert.equal(entry.postedNote, "Posted by hand");
    assert.equal((await claimReel(dir, { isLive: live, pid: 100, now: later(6_000), pidAlive: alive })).claimed, null);
    await assert.rejects(markReelPosted(dir, "a"), /a is posted/);
    await assert.rejects(reofferReel(dir, "a", 1, "why"), /a is posted/);
  });
}

test("no other reel can be marked posted, and a note is at most 300 characters", async () => {
  const dir = await queueDir();
  for (const status of ["pending", "building", "failed", "rejected", "post_failed", "made"]) {
    await writeFile(path.join(dir, "b.json"), JSON.stringify({ slug: "b", status, queuedAt: T0.toISOString() }));
    await assert.rejects(markReelPosted(dir, "b"), new RegExp(`b is ${status}`));
  }
  await readyReel(dir, "a");
  await assert.rejects(markReelPosted(dir, "a", "x".repeat(301)), /301 characters/);
  assert.equal((await entryOf(dir, "a")).status, "ready");
});
