import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, open, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { listReelQueue, markReel, type ReelQueueEntry } from "./x-queue";
import { writeDurably } from "./durable";
import { releasePost, addPostNote, claimPost, markPostDone, markPostFailed, recordPost, markReelPosted, moveReel, ReelRefused, STALE_POST_MS } from "./reel-queue";

const exec = promisify(execFile);
const T0 = new Date("2026-12-26T09:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);
const alive = () => true;
const dead = () => false;
const HASH = createHash("sha256").update("the video").digest("hex");
const INTERRUPTED = "The poster stopped partway through. Check each platform before trying again.";

const queueDir = () => mkdtemp(path.join(tmpdir(), "sd-reelpost-"));

async function add(dir: string, slug: string, over: Partial<ReelQueueEntry> = {}): Promise<void> {
  const video = path.join(dir, `${slug}.mp4`);
  await writeFile(video, "the video");
  const entry: ReelQueueEntry = { vertical: "news", slug, title: `Title of ${slug}`, url: "u", status: "approved", queuedAt: "2026-12-23T09:00:00Z", approvedAt: "2026-12-24T09:00:00Z", video, videoHash: HASH, ...over };
  await writeFile(path.join(dir, `${slug}.json`), JSON.stringify(entry));
}

const entryOf = async (dir: string, slug: string) => (await listReelQueue(dir)).find((e) => e.slug === slug)!;
const claim = (dir: string, pid = 100, now = T0, pidAlive: (pid: number) => boolean = alive) => claimPost(dir, { pid, now, pidAlive });

test("claiming takes the reel approved longest ago and marks it posting", async () => {
  const dir = await queueDir();
  await add(dir, "newer", { approvedAt: "2026-12-25T09:00:00Z", queuedAt: "2026-12-01T09:00:00Z" });
  await add(dir, "older", { approvedAt: "2026-12-24T09:00:00Z" });

  assert.equal((await claim(dir))?.slug, "older");
  const entry = await entryOf(dir, "older");
  assert.deepEqual([entry.status, entry.postingPid, entry.postingAt], ["posting", 100, T0.toISOString()]);
  assert.equal((await entryOf(dir, "newer")).status, "approved");
});

test("only one reel is posting at a time", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await add(dir, "b");
  await claim(dir);
  assert.equal(await claim(dir, 200, later(1000)), null);
  assert.equal((await entryOf(dir, "b")).status, "approved");
});

test("two claims at the same moment give out one reel", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await add(dir, "b");
  const claimed = await Promise.all([claim(dir, 100), claim(dir, 200)]);
  assert.equal(claimed.filter(Boolean).length, 1);
  assert.equal((await listReelQueue(dir)).filter((e) => e.status === "posting").length, 1);
});

for (const status of ["pending", "building", "ready", "rejected", "failed", "posted", "made"] as const) {
  test(`a ${status} reel is never claimed for posting`, async () => {
    const dir = await queueDir();
    await add(dir, "a", { status });
    assert.equal(await claim(dir), null);
    assert.equal((await entryOf(dir, "a")).status, status);
  });
}

test("a failed post is claimed again only when it was marked safe to retry", async () => {
  const dir = await queueDir();
  await add(dir, "a", { status: "post_failed" });
  assert.equal(await claim(dir), null);
  await add(dir, "b", { status: "post_failed", postRetry: true, postProblem: "x", posts: { facebook: { id: "1", at: "t" } } });
  const claimed = await claim(dir);
  assert.equal(claimed?.slug, "b");
  assert.deepEqual(claimed?.posts, { facebook: { id: "1", at: "t" } });
  assert.equal((await entryOf(dir, "b")).postRetry, undefined);
});

test("a video that changed after approval is not posted", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await writeFile(path.join(dir, "a.mp4"), "another video");
  assert.equal(await claim(dir), null);
  const entry = await entryOf(dir, "a");
  assert.equal(entry.status, "post_failed");
  assert.equal(entry.postRetry, undefined);
  assert.match(entry.postProblem!, /not the one you approved/);
});

test("a video that has gone is not posted", async () => {
  const dir = await queueDir();
  await add(dir, "a", { video: path.join(dir, "gone.mp4") });
  assert.equal(await claim(dir), null);
  assert.equal((await entryOf(dir, "a")).status, "post_failed");
});

for (const [why, pidAlive, now] of [["its process is dead", dead, later(1000)], ["it is far too old to still be running", alive, later(STALE_POST_MS + 1)]] as const) {
  test(`a posting reel is failed, not reclaimed, when ${why}`, async () => {
    const dir = await queueDir();
    await add(dir, "a");
    await claim(dir);
    await recordPost(dir, "a", "facebook", { id: "fb1" });
    assert.equal(await claim(dir, 200, now, pidAlive), null);
    const entry = await entryOf(dir, "a");
    assert.deepEqual([entry.status, entry.postProblem, entry.postRetry, entry.postingPid], ["post_failed", INTERRUPTED, undefined, undefined]);
    assert.equal(entry.posts?.facebook?.id, "fb1");
    assert.equal(await claim(dir, 300, later(STALE_POST_MS * 2), dead), null);
  });
}

test("recording stores the id and never overwrites it", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await claim(dir);
  await recordPost(dir, "a", "youtube", { id: "y1", url: "https://youtube.com/shorts/y1" }, T0);
  await assert.rejects(recordPost(dir, "a", "youtube", { id: "y2" }), ReelRefused);
  assert.deepEqual((await entryOf(dir, "a")).posts, { youtube: { id: "y1", url: "https://youtube.com/shorts/y1", at: T0.toISOString() } });
});

test("recording refuses an empty id and a reel that is not posting", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await assert.rejects(recordPost(dir, "a", "facebook", { id: "1" }), /a is approved, expected posting/);
  await claim(dir);
  await assert.rejects(recordPost(dir, "a", "facebook", { id: " " }), /no id/);
});

test("done needs all three platforms, and posted is final", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await claim(dir);
  await recordPost(dir, "a", "facebook", { id: "1" });
  await recordPost(dir, "a", "instagram", { id: "2" });
  await assert.rejects(markPostDone(dir, "a"), /youtube/);
  await recordPost(dir, "a", "youtube", { id: "3" });
  await markPostDone(dir, "a", later(60_000));
  const entry = await entryOf(dir, "a");
  assert.deepEqual([entry.status, entry.postedAt, entry.postingPid], ["posted", later(60_000).toISOString(), undefined]);

  assert.equal(await claim(dir), null);
  await assert.rejects(markPostFailed(dir, "a", "x"), /a is posted/);
  await assert.rejects(recordPost(dir, "a", "facebook", { id: "9" }), /a is posted/);
  await assert.rejects(markReelPosted(dir, "a"), /a is posted/);
  await assert.rejects(moveReel(dir, "a", "post_failed"), /a is posted/);
});

test("a failure counts the attempt and is retried only when asked", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await claim(dir);
  await markPostFailed(dir, "a", "Facebook said no.", true);
  let entry = await entryOf(dir, "a");
  assert.deepEqual([entry.status, entry.postProblem, entry.postAttempts, entry.postRetry], ["post_failed", "Facebook said no.", 1, true]);
  await claim(dir);
  await markPostFailed(dir, "a", "Again.");
  entry = await entryOf(dir, "a");
  assert.deepEqual([entry.postAttempts, entry.postRetry], [2, undefined]);
});

test("a failure reason must be there and no longer than 300 characters", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await claim(dir);
  await assert.rejects(markPostFailed(dir, "a", " "), /empty/);
  await assert.rejects(markPostFailed(dir, "a", "x".repeat(301)), /the limit is 300/);
  assert.equal((await entryOf(dir, "a")).status, "posting");
});

test("the owner can mark a failed post as posted by hand, and it is not retried", async () => {
  const dir = await queueDir();
  await add(dir, "a", { status: "post_failed", postRetry: true, postProblem: "x" });
  await markReelPosted(dir, "a");
  const entry = await entryOf(dir, "a");
  assert.deepEqual([entry.status, entry.postRetry, entry.postProblem], ["posted", undefined, undefined]);
  assert.equal(await claim(dir), null);
});

function cli(dir: string, input: string, ...args: string[]) {
  const run = exec(process.execPath, ["--import", "tsx", "scripts/social-x.ts", ...args], { env: { ...process.env, SD_QUEUE_KIND: "reels", SD_X_QUEUE: dir } });
  run.child.stdin?.on("error", () => {});
  run.child.stdin?.end(input);
  return run;
}

test("the command line claims, records and finishes a post", async () => {
  const dir = await queueDir();
  await mkdir(dir, { recursive: true });
  assert.equal((await cli(dir, "", "post-claim", "--pid", String(process.pid))).stdout, "null\n");
  await add(dir, "a");
  assert.equal(JSON.parse((await cli(dir, "", "post-claim", "--pid", String(process.pid))).stdout).slug, "a");
  for (const platform of ["facebook", "instagram", "youtube"]) await cli(dir, JSON.stringify({ id: `${platform}-1` }), "post-record", "a", platform);
  await assert.rejects(cli(dir, '{"id":"2"}', "post-record", "a", "facebook"), (err: Error & { code?: number }) => err.code === 3);
  await cli(dir, "", "post-done", "a");
  assert.equal(JSON.parse(await readFile(path.join(dir, "a.json"), "utf-8")).status, "posted");
});

test("the command line records a failure with the reason from stdin", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await cli(dir, "", "post-claim", "--pid", String(process.pid));
  await cli(dir, "It did not go.\n", "post-failed", "a", "--retry");
  const entry = await entryOf(dir, "a");
  assert.deepEqual([entry.status, entry.postProblem, entry.postRetry], ["post_failed", "It did not go.", true]);
});

test("the command line refuses an unknown platform, a claim with no pid and a reason given as an argument", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await assert.rejects(cli(dir, "", "post-claim"), /post-claim needs --pid/);
  await cli(dir, "", "post-claim", "--pid", String(process.pid));
  await assert.rejects(cli(dir, '{"id":"1"}', "post-record", "a", "tiktok"), /usage: social-reels/);
  await assert.rejects(cli(dir, "", "post-failed", "a", "why"), /usage: social-reels/);
  await assert.rejects(cli(dir, "not json", "post-record", "a", "facebook"), /post-record/);
});

for (const [from, over] of [["approved", {}], ["post_failed", { status: "post_failed" as const, postRetry: true, postAttempts: 1 }]] as const) {
  test(`releasing a claim puts a reel back as it was: ${from}`, async () => {
    const dir = await queueDir();
    await add(dir, "a", over);
    await claim(dir);
    await releasePost(dir, "a");
    const entry = await entryOf(dir, "a");
    assert.deepEqual([entry.status, entry.postRetry, entry.postingPid, entry.claimedFrom], [from, from === "post_failed" || undefined, undefined, undefined]);
    assert.equal(entry.postAttempts, over && "postAttempts" in over ? 1 : undefined);
    assert.equal((await claim(dir))?.slug, "a");
  });
}

test("notes about a post are kept once it is posted", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await claim(dir);
  await addPostNote(dir, "a", "Facebook cover was not set");
  for (const platform of ["facebook", "instagram", "youtube"] as const) await recordPost(dir, "a", platform, { id: platform });
  await markPostDone(dir, "a");
  assert.deepEqual((await entryOf(dir, "a")).postNotes, ["Facebook cover was not set"]);
  await assert.rejects(addPostNote(dir, "a", "late"), /a is posted/);
});

const copies = async (dir: string, slug: string): Promise<string> => {
  const folder = path.join(dir, ".job", "post", slug);
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, "reel.mp4"), "copy");
  return folder;
};

test("the upload copies of an interrupted post, or one marked posted by hand, are removed", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await claim(dir);
  const interrupted = await copies(dir, "a");
  await claim(dir, 200, later(1000), dead);
  assert.equal(existsSync(interrupted), false);
  const byHand = await copies(dir, "a");
  await markReelPosted(dir, "a");
  assert.equal(existsSync(byHand), false);
});

const lockWith = async (dir: string, pid: string) => {
  await mkdir(path.join(dir, ".lock"), { recursive: true });
  await writeFile(path.join(dir, ".lock", "post.lock"), pid);
};

test("a claim lock left by a dead run is taken over, and a live one is respected", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await lockWith(dir, "4242");
  assert.equal(await claim(dir, 100, T0, alive), null);
  await assert.rejects(markReelPosted(dir, "a", undefined, T0, alive), /another run/);
  assert.equal((await claim(dir, 100, T0, (pid: number) => pid !== 4242))?.slug, "a");
  assert.deepEqual(await readdir(path.join(dir, ".lock")), []);
});

test("two runs taking over one dead lock still give out one reel", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await add(dir, "b");
  await lockWith(dir, "4242");
  const notDead = (pid: number) => pid !== 4242;
  const claimed = await Promise.all([claim(dir, 100, T0, notDead), claim(dir, 200, T0, notDead)]);
  assert.equal(claimed.filter(Boolean).length, 1);
});

for (const status of ["posting", "posted", "post_failed"] as const) {
  test(`the old builder's made cannot overwrite a ${status} reel`, async () => {
    const dir = await queueDir();
    await add(dir, "a", { status });
    await assert.rejects(markReel(dir, "a", { status: "made", video: "/v" }), new RegExp(`a is ${status}`));
  });
}

test("a queue entry is flushed to disk before and after it takes the old one's place", async () => {
  const file = path.join(await queueDir(), "a.json");
  const steps: string[] = [];
  await writeDurably(file, "words", {
    open: async (target, flags) => {
      const handle = await open(target, flags);
      const name = target === file ? "file" : flags === "r" ? "folder" : "temp";
      return { writeFile: (data: string) => (steps.push(`write ${name}`), handle.writeFile(data)), sync: () => (steps.push(`sync ${name}`), handle.sync()), close: () => handle.close() };
    },
    rename: async (from, to) => (steps.push("rename"), rename(from, to)),
  });
  assert.deepEqual(steps, ["write temp", "sync temp", "rename", "sync folder"]);
  assert.equal(await readFile(file, "utf-8"), "words");
});

test("the command line releases a claim and keeps a note", async () => {
  const dir = await queueDir();
  await add(dir, "a");
  await cli(dir, "", "post-claim", "--pid", String(process.pid));
  await cli(dir, "Facebook cover was not set", "post-note", "a");
  await cli(dir, "", "post-release", "a");
  const entry = await entryOf(dir, "a");
  assert.deepEqual([entry.status, entry.postNotes], ["approved", ["Facebook cover was not set"]]);
});
