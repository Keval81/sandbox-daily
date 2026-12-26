import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { reelPreview, type ReelPreviewRequest } from "./reel-preview";
import type { ReelQueueEntry, ReelStatus } from "./x-queue";

const VIDEO = "0123456789";
const COVER = "cover bytes";

const queueDir = () => mkdtemp(path.join(tmpdir(), "sd-reelpreview-"));

async function addReel(dir: string, slug: string, patch: Partial<ReelQueueEntry> = {}): Promise<void> {
  const reelDir = path.join(dir, slug);
  await mkdir(reelDir, { recursive: true });
  await writeFile(path.join(reelDir, "reel.mp4"), VIDEO);
  await writeFile(path.join(reelDir, "cover.jpg"), COVER);
  const entry: ReelQueueEntry = {
    vertical: "news",
    slug,
    title: `Title of ${slug}`,
    url: `https://sandboxdaily.online/news/${slug}`,
    status: "ready",
    queuedAt: "2026-12-23T09:00:00.000Z",
    reelDir,
    video: path.join(reelDir, "reel.mp4"),
    cover: path.join(reelDir, "cover.jpg"),
    version: 2,
    ...patch,
  };
  await writeFile(path.join(dir, `${slug}.json`), JSON.stringify(entry));
}

const ask = (dir: string, patch: Partial<ReelPreviewRequest> = {}) =>
  reelPreview(dir, { method: "GET", slug: "a-reel", version: "2", part: "video", range: null, ...patch });

test("serves the video of a ready reel", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  const res = await ask(dir);

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "video/mp4");
  assert.equal(res.headers.get("content-length"), "10");
  assert.equal(res.headers.get("accept-ranges"), "bytes");
  assert.equal(await res.text(), VIDEO);
});

test("still serves a reel while it is posting", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel", { status: "posting" });
  assert.equal((await ask(dir, { part: "cover" })).status, 200);
});

test("serves the cover of an approved reel", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel", { status: "approved" });

  const res = await ask(dir, { part: "cover" });

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/jpeg");
  assert.equal(await res.text(), COVER);
});

test("answers 404 for a slug with no ready entry", async () => {
  const dir = await queueDir();
  assert.equal((await ask(dir)).status, 404);

  const others: ReelStatus[] = ["pending", "building", "posted", "failed", "rejected", "post_failed", "made"];
  for (const status of others) {
    await addReel(dir, "a-reel", { status });
    assert.equal((await ask(dir)).status, 404, status);
  }
});

test("answers 404 for a stale version", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  for (const version of ["1", "3", "", "02", null]) {
    assert.equal((await ask(dir, { version })).status, 404, String(version));
  }
});

test("answers 404 for an entry with no whole-number version", async () => {
  const dir = await queueDir();

  for (const [held, asked] of [[undefined, "undefined"], [null, "null"], ["2", "2"], [1.5, "1.5"]] as const) {
    await addReel(dir, "a-reel", { version: held as number | undefined });
    assert.equal((await ask(dir, { version: asked })).status, 404, String(held));
  }
});

test("answers a HEAD request with headers and no body, so no file is opened", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  const whole = await ask(dir, { method: "HEAD" });
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-length"), "10");
  assert.equal(whole.body, null);

  const part = await ask(dir, { method: "HEAD", range: "bytes=2-5" });
  assert.equal(part.status, 206);
  assert.equal(part.body, null);
});

test("answers 404 for a part that is neither video nor cover", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  for (const part of ["report", "", null]) {
    assert.equal((await ask(dir, { part })).status, 404, String(part));
  }
});

test("refuses a slug with a slash or dots", async () => {
  const dir = await queueDir();
  const inner = path.join(dir, "reels");
  await mkdir(inner);
  await addReel(dir, "outside");
  await addReel(inner, "a.b");

  for (const slug of ["../outside", "a.b", "a/b", "..", "A-Reel", "", "a".repeat(81)]) {
    assert.equal((await ask(inner, { slug })).status, 404, slug);
  }
});

test("never serves a file outside the reels folder", async () => {
  const dir = await queueDir();
  const elsewhere = await queueDir();
  await writeFile(path.join(elsewhere, "reel.mp4"), "private");
  await writeFile(path.join(elsewhere, "secret.jpg"), "private");

  await addReel(dir, "a-reel", { reelDir: elsewhere, cover: path.join(elsewhere, "secret.jpg") });
  assert.equal((await ask(dir)).status, 404);
  assert.equal((await ask(dir, { part: "cover" })).status, 404);

  await addReel(dir, "linked");
  await symlink(path.join(elsewhere, "secret.jpg"), path.join(dir, "linked", "link.jpg"));
  await addReel(dir, "linked", { cover: path.join(dir, "linked", "link.jpg") });
  assert.equal((await ask(dir, { slug: "linked", part: "cover" })).status, 404);
});

test("answers 404 when the file is gone or the entry has no path for it", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel", { reelDir: undefined, cover: path.join(dir, "a-reel", "missing.jpg") });

  assert.equal((await ask(dir)).status, 404);
  assert.equal((await ask(dir, { part: "cover" })).status, 404);
});

test("answers a range request with 206", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  const cases = [
    { range: "bytes=2-5", contentRange: "bytes 2-5/10", body: "2345" },
    { range: "bytes=7-", contentRange: "bytes 7-9/10", body: "789" },
    { range: "bytes=-3", contentRange: "bytes 7-9/10", body: "789" },
    { range: "bytes=8-500", contentRange: "bytes 8-9/10", body: "89" },
    { range: "bytes=-500", contentRange: "bytes 0-9/10", body: VIDEO },
  ];
  for (const { range, contentRange, body } of cases) {
    const res = await ask(dir, { range });
    assert.equal(res.status, 206, range);
    assert.equal(res.headers.get("content-range"), contentRange, range);
    assert.equal(res.headers.get("content-length"), String(body.length), range);
    assert.equal(await res.text(), body, range);
  }
});

test("answers 416 for a range past the end of the file", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  for (const range of ["bytes=10-", "bytes=-0"]) {
    const res = await ask(dir, { range });
    assert.equal(res.status, 416, range);
    assert.equal(res.headers.get("content-range"), "bytes */10", range);
  }
});

test("serves the whole file for a range it does not understand", async () => {
  const dir = await queueDir();
  await addReel(dir, "a-reel");

  for (const range of ["bytes=5-2", "bytes=0-1,3-4", "bytes=-", "items=0-1"]) {
    const res = await ask(dir, { range });
    assert.equal(res.status, 200, range);
    assert.equal(await res.text(), VIDEO, range);
  }
});
