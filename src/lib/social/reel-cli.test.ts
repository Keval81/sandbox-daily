import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

async function queueWith(status: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "sd-reelcli-"));
  const entry = { vertical: "news", slug: "a", title: "T", url: "u", status, queuedAt: "2026-12-23T09:00:00Z", videoHash: "abc" };
  await writeFile(path.join(dir, "a.json"), JSON.stringify(entry));
  return dir;
}

const reels = (dir: string, ...args: string[]) =>
  exec(process.execPath, ["--import", "tsx", "scripts/social-x.ts", ...args], {
    env: { ...process.env, SD_QUEUE_KIND: "reels", SD_X_QUEUE: dir },
  });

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
