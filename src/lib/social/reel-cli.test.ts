import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

const VIDEO_HASH = createHash("sha256").update("the video").digest("hex");

async function queueWith(status: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "sd-reelcli-"));
  const video = path.join(dir, "video.bin");
  await writeFile(video, "the video");
  const entry = { vertical: "news", slug: "a", title: "T", url: "u", status, queuedAt: "2026-12-23T09:00:00Z", version: 1, video, videoHash: VIDEO_HASH };
  await writeFile(path.join(dir, "a.json"), JSON.stringify(entry));
  return dir;
}

const reels = (dir: string, ...args: string[]) => reelsWithInput(dir, "", ...args);

function reelsWithInput(dir: string, input: string, ...args: string[]) {
  const run = exec(process.execPath, ["--import", "tsx", "scripts/social-x.ts", ...args], {
    env: { ...process.env, SD_QUEUE_KIND: "reels", SD_X_QUEUE: dir },
  });
  run.child.stdin?.on("error", () => {});
  run.child.stdin?.end(input);
  return run;
}

const entryOf = async (dir: string) => JSON.parse(await readFile(path.join(dir, "a.json"), "utf-8"));

for (const to of ["approved", "rejected"]) {
  test(`reels move makes a ready reel ${to}`, async () => {
    const dir = await queueWith("ready");
    await reels(dir, "move", "a", to);
    assert.equal((await entryOf(dir)).status, to);
  });
}

test("reels move cannot mark a reel posted", async () => {
  const dir = await queueWith("approved");
  await assert.rejects(reels(dir, "move", "a", "posted"), /usage: social-reels/);
  assert.equal((await entryOf(dir)).status, "approved");
});

for (const why of ["wan", "change"]) {
  test(`reels requeue sends a ready reel back for a ${why}`, async () => {
    const dir = await queueWith("ready");
    await reels(dir, "requeue", "a", why);
    const entry = await entryOf(dir);
    assert.equal(entry.status, "pending");
    assert.equal(entry.rebuild, why);
    assert.equal(entry.version, 2);
  });
}

test("reels requeue refuses an unknown reason", async () => {
  const dir = await queueWith("ready");
  await assert.rejects(reels(dir, "requeue", "a", "again"), /usage: social-reels/);
  assert.equal((await entryOf(dir)).status, "ready");
});

for (const field of ["caption", "changeNote"]) {
  test(`reels set-text stores the ${field} read from stdin`, async () => {
    const dir = await queueWith("ready");
    const text = "--help $(rm -rf) 'quoted'\nsecond line — café";
    await reelsWithInput(dir, `${text}\n`, "set-text", "a", field);
    assert.equal((await entryOf(dir))[field], text);
  });
}

test("reels set-text refuses text given as an argument, or another field", async () => {
  const dir = await queueWith("ready");
  await assert.rejects(reelsWithInput(dir, "x", "set-text", "a", "caption", "from argv"), /usage: social-reels/);
  await assert.rejects(reelsWithInput(dir, "x", "set-text", "a", "status"), /usage: social-reels/);
  assert.equal((await entryOf(dir)).caption, undefined);
});

test("reels set-text exits with the reason when stdin is empty", async () => {
  const dir = await queueWith("ready");
  await assert.rejects(reelsWithInput(dir, "", "set-text", "a", "caption"), /caption is empty/);
});

test("reels restore gives a failed rebuild back with the earlier video", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "sd-reelcli-"));
  const video = path.join(dir, "video.bin");
  await writeFile(video, "old video");
  const hash = createHash("sha256").update("old video").digest("hex");
  const entry = { vertical: "news", slug: "a", title: "T", url: "u", status: "failed", queuedAt: "2026-12-23T09:00:00Z", version: 2, rebuild: "wan", previousHash: hash, videoHash: hash, video, attempts: 2 };
  await writeFile(path.join(dir, "a.json"), JSON.stringify(entry));

  await reels(dir, "restore", "a", "The Wan pass did not run: no balance");

  const after = await entryOf(dir);
  assert.equal(after.status, "ready");
  assert.equal(after.version, 2);
  assert.equal(after.rebuildProblem, "The Wan pass did not run: no balance");
});

for (const status of ["posted", "approved", "rejected", "post_failed"]) {
  test(`reels failed cannot touch a ${status} reel`, async () => {
    const dir = await queueWith(status);
    await assert.rejects(reels(dir, "failed", "a", "why"), new RegExp(`a is ${status}`));
    assert.equal((await entryOf(dir)).status, status);
  });
}

test("reels restore records what the rebuild spent", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "sd-reelcli-"));
  const video = path.join(dir, "video.bin");
  await writeFile(video, "old video");
  const hash = createHash("sha256").update("old video").digest("hex");
  const entry = { vertical: "news", slug: "a", title: "T", url: "u", status: "failed", queuedAt: "2026-12-23T09:00:00Z", version: 2, rebuild: "wan", previousHash: hash, videoHash: hash, video, attempts: 2 };
  await writeFile(path.join(dir, "a.json"), JSON.stringify(entry));

  await reels(dir, "restore", "a", "--credits=19", "--wan-used", "The pass may have been charged");

  const after = await entryOf(dir);
  assert.equal(after.credits, 19);
  assert.equal(after.wanUsed, true);
  assert.equal(after.rebuildProblem, "The pass may have been charged");
});

test("reels build-failed --final fails at once, with no quiet retry", async () => {
  const dir = await queueWith("building");
  const { stdout } = await reels(dir, "build-failed", "a", "--final", "Credits were spent");
  assert.equal(stdout, "failed\n");
  const entry = await entryOf(dir);
  assert.equal(entry.status, "failed");
  assert.equal(entry.lastError, "Credits were spent");
});

test("reels unclaim hands a building reel back without counting a try", async () => {
  const dir = await queueWith("building");
  await reels(dir, "unclaim", "a");
  const entry = await entryOf(dir);
  assert.equal(entry.status, "pending");
  assert.equal(entry.attempts, undefined);
});

for (const status of ["building", "failed"]) {
  test(`reels audit-pending holds a ${status} reel as building`, async () => {
    const dir = await queueWith(status);
    await reels(dir, "audit-pending", "a");
    const entry = await entryOf(dir);
    assert.equal(entry.status, "building");
    assert.equal(entry.auditPending, true);
  });
}

test("reels audit-pending refuses an answered reel", async () => {
  const dir = await queueWith("approved");
  await assert.rejects(reels(dir, "audit-pending", "a"), /a is approved/);
});

const refusedWith = (message: RegExp) => (err: Error & { code?: number }) => err.code === 3 && message.test(err.message);

test("a refusal under a queue rule exits 3, so the build job can tell it from a fault", async () => {
  const dir = await queueWith("ready");
  await writeFile(path.join(dir, "video.bin"), "another video");
  await assert.rejects(reels(dir, "move", "a", "approved"), refusedWith(/not the video/));
  await assert.rejects(reelsWithInput(dir, "", "set-text", "a", "caption"), refusedWith(/caption is empty/));
  await assert.rejects(reels(dir, "move", "ghost", "approved"), (err: Error & { code?: number }) => err.code === 1);
});

test("reels reoffer gives the ready reel back as the next version", async () => {
  const dir = await queueWith("ready");
  await reels(dir, "reoffer", "a", "1", "Your answer was not applied: x. Please answer again.");
  const entry = await entryOf(dir);
  assert.equal(entry.version, 2);
  assert.equal(entry.rebuildProblem, "Your answer was not applied: x. Please answer again.");
  await assert.rejects(reels(dir, "reoffer", "a", "x", "why"), /usage: social-reels/);
});

test("reels mark-posted marks a reel posted, with a note read from stdin only when asked", async () => {
  const dir = await queueWith("ready");
  await reelsWithInput(dir, "--help $(rm -rf) by hand\n", "mark-posted", "a", "--note");
  const entry = await entryOf(dir);
  assert.equal(entry.status, "posted");
  assert.equal(entry.postedNote, "--help $(rm -rf) by hand");

  const bare = await queueWith("approved");
  await reels(bare, "mark-posted", "a");
  assert.equal((await entryOf(bare)).postedNote, undefined);
  await assert.rejects(reels(bare, "mark-posted", "a"), /a is posted/);
  await assert.rejects(reels(bare, "mark-posted", "a", "a note"), /usage: social-reels/);
});
