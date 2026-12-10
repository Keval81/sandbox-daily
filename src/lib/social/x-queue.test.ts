import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { X_CAPTION_LIMIT_WITH_LINK, composeXPost, enqueueXPost, listXQueue, markXPost, dueXPosts, queuePublishedStory, enqueueYouTubeStill, enqueueReel, listReelQueue, dueReels, markReel, queuePublishedReel, type ReelQueueEntry } from "./x-queue";

const queueDir = () => mkdtemp(path.join(tmpdir(), "sd-xqueue-"));
const story = { vertical: "news", slug: "a-story", caption: "Something happened.", siteUrl: "https://sandboxdaily.online" };

test("the post is the caption, a blank line, then the story's address", () => {
  assert.equal(
    composeXPost("Something happened.", "https://sandboxdaily.online/news/a-story"),
    "Something happened.\n\nhttps://sandboxdaily.online/news/a-story"
  );
});

test("a caption leaves room for the link, which X always counts as 23 characters", () => {
  assert.equal(X_CAPTION_LIMIT_WITH_LINK, 255);
});

test("queueing a story records its caption and live address as pending", async () => {
  const dir = await queueDir();

  const result = await enqueueXPost(dir, story, new Date("2026-12-10T12:00:00Z"));

  assert.deepEqual(result, { queued: true });
  const [entry] = await listXQueue(dir);
  assert.equal(entry.status, "pending");
  assert.equal(entry.url, "https://sandboxdaily.online/news/a-story");
  assert.equal(entry.caption, "Something happened.");
  assert.equal(entry.queuedAt, "2026-12-10T12:00:00.000Z");
});

test("approving the same story again does not queue a second post", async () => {
  const dir = await queueDir();
  await enqueueXPost(dir, story);

  const again = await enqueueXPost(dir, { ...story, caption: "Edited." });

  assert.deepEqual(again, { queued: false, reason: "already queued" });
  assert.equal((await listXQueue(dir)).length, 1);
  assert.equal((await listXQueue(dir))[0].caption, "Something happened.");
});

test("a story with no caption is not queued, and says why", async () => {
  const dir = await queueDir();

  const result = await enqueueXPost(dir, { ...story, caption: "   " });

  assert.deepEqual(result, { queued: false, reason: "no X caption" });
  assert.equal((await listXQueue(dir)).length, 0);
});

test("a caption too long to fit beside the link is not queued, and says by how much", async () => {
  const dir = await queueDir();

  const result = await enqueueXPost(dir, { ...story, caption: "x".repeat(260) });

  assert.deepEqual(result, { queued: false, reason: "X caption is 5 characters too long to fit with the link (260/255)" });
});

test("only pending posts whose story is live are due", async () => {
  const dir = await queueDir();
  await enqueueXPost(dir, story);
  await enqueueXPost(dir, { ...story, slug: "not-deployed-yet" });
  const live = async (url: string) => url.endsWith("/a-story");

  const due = await dueXPosts(dir, live);

  assert.deepEqual(due.map((e) => e.slug), ["a-story"]);
});

test("a posted story keeps its post id and is never due again", async () => {
  const dir = await queueDir();
  await enqueueXPost(dir, story);

  await markXPost(dir, "a-story", { status: "posted", postId: "123" }, new Date("2026-12-10T12:05:00Z"));

  const [entry] = await listXQueue(dir);
  assert.equal(entry.status, "posted");
  assert.equal(entry.postId, "123");
  assert.equal(entry.postedAt, "2026-12-10T12:05:00.000Z");
  assert.deepEqual(await dueXPosts(dir, async () => true), []);
});

test("a failed post keeps the reason and is not retried on its own", async () => {
  const dir = await queueDir();
  await enqueueXPost(dir, story);

  await markXPost(dir, "a-story", { status: "failed", error: "X said no" });

  assert.equal((await listXQueue(dir))[0].error, "X said no");
  assert.deepEqual(await dueXPosts(dir, async () => true), []);
});

test("marking a story that was never queued fails loudly", async () => {
  const dir = await queueDir();
  await assert.rejects(markXPost(dir, "ghost", { status: "posted", postId: "1" }), /not in the X queue: ghost/);
});

test("the queue is one readable file per story", async () => {
  const dir = await queueDir();
  await enqueueXPost(dir, story);
  const raw = JSON.parse(await readFile(path.join(dir, "a-story.json"), "utf-8"));
  assert.equal(raw.slug, "a-story");
});

const contentWith = async (frontmatter: string) => {
  const root = await mkdtemp(path.join(tmpdir(), "sd-xcontent-"));
  const { mkdir, writeFile } = await import("node:fs/promises");
  await mkdir(path.join(root, "news"), { recursive: true });
  await writeFile(path.join(root, "news", "2026-12-08-a-story.md"), `---\nslug: a-story\n${frontmatter}---\n\nbody\n`, "utf-8");
  return root;
};

test("a story that is already published can be queued by name", async () => {
  const dir = await queueDir();
  const content = await contentWith("status: published\nsocial_post: Already out.\n");

  const result = await queuePublishedStory(content, dir, "news", "a-story", "https://sandboxdaily.online");

  assert.deepEqual(result, { queued: true });
  assert.equal((await listXQueue(dir))[0].caption, "Already out.");
});

test("a story still waiting for review cannot be queued by name", async () => {
  const dir = await queueDir();
  const content = await contentWith("status: pending\nsocial_post: Not yet.\n");

  const result = await queuePublishedStory(content, dir, "news", "a-story", "https://sandboxdaily.online");

  assert.deepEqual(result, { queued: false, reason: "news/a-story is pending, not published" });
});

test("queueing a story that does not exist says where it looked", async () => {
  const dir = await queueDir();
  const content = await contentWith("status: published\n");

  const result = await queuePublishedStory(content, dir, "news", "ghost", "https://sandboxdaily.online");

  assert.equal(result.queued, false);
  assert.match((result as { reason: string }).reason, /no story with slug ghost in .*news/);
});

test("an image given when queueing is stored on the entry", async () => {
  const dir = await queueDir();

  await enqueueXPost(dir, { ...story, image: "/images/articles/a-story.webp" });

  assert.equal((await listXQueue(dir))[0].image, "/images/articles/a-story.webp");
});

test("an entry queued without an image has none", async () => {
  const dir = await queueDir();

  await enqueueXPost(dir, story);

  assert.equal((await listXQueue(dir))[0].image, undefined);
});

test("queueing a published story by name carries its hero image", async () => {
  const dir = await queueDir();
  const content = await contentWith("status: published\nsocial_post: Already out.\nhero_image: /images/articles/a-story.webp\n");

  await queuePublishedStory(content, dir, "news", "a-story", "https://sandboxdaily.online");

  assert.equal((await listXQueue(dir))[0].image, "/images/articles/a-story.webp");
});

test("a YouTube still with no illustration is not queued", async () => {
  const dir = await queueDir();

  const result = await enqueueYouTubeStill(dir, story);

  assert.deepEqual(result, { queued: false, reason: "no illustration" });
  assert.deepEqual(await listXQueue(dir), []);
});

test("a YouTube still with an illustration is queued with its image", async () => {
  const dir = await queueDir();

  const result = await enqueueYouTubeStill(dir, { ...story, image: "/images/articles/a-story.webp" });

  assert.deepEqual(result, { queued: true });
  assert.equal((await listXQueue(dir))[0].image, "/images/articles/a-story.webp");
});

test("a YouTube still keeps the same caption length rule as X", async () => {
  const dir = await queueDir();

  const result = await enqueueYouTubeStill(dir, { ...story, caption: "x".repeat(256), image: "/images/articles/a-story.webp" });

  assert.equal(result.queued, false);
});

const reelStory = { vertical: "news", slug: "a-story", title: "A Story", siteUrl: "https://sandboxdaily.online" };

test("queueing a reel records the title and live address as pending", async () => {
  const dir = await queueDir();

  const result = await enqueueReel(dir, reelStory, new Date("2026-12-10T12:00:00Z"));

  assert.deepEqual(result, { queued: true });
  const [entry] = await listReelQueue(dir);
  assert.deepEqual(entry, {
    vertical: "news",
    slug: "a-story",
    title: "A Story",
    url: "https://sandboxdaily.online/news/a-story",
    status: "pending",
    queuedAt: "2026-12-10T12:00:00.000Z",
  });
});

test("approving a story again does not reset its reel, whatever state it is in", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, reelStory);
  await markReel(dir, "a-story", { status: "made", video: "/tmp/a-story.mp4" });

  const again = await enqueueReel(dir, { ...reelStory, title: "Edited" });

  assert.deepEqual(again, { queued: false, reason: "already queued" });
  const [entry] = await listReelQueue(dir);
  assert.equal(entry.status, "made");
  assert.equal(entry.title, "A Story");
});

test("a reel with no title is not queued, and says why", async () => {
  const dir = await queueDir();

  const result = await enqueueReel(dir, { ...reelStory, title: "  " });

  assert.deepEqual(result, { queued: false, reason: "no title" });
  assert.equal((await listReelQueue(dir)).length, 0);
});

test("a reel is independent of the X queue for the same story", async () => {
  const xDir = await queueDir();
  const reelDir = await queueDir();
  await enqueueXPost(xDir, story);

  await enqueueReel(reelDir, reelStory);

  assert.equal((await listReelQueue(reelDir)).length, 1);
});

test("marking a reel made records the video and when", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, reelStory);

  await markReel(dir, "a-story", { status: "made", video: "/out/a-story.mp4" }, new Date("2026-12-10T13:00:00Z"));

  const [entry] = await listReelQueue(dir);
  assert.equal(entry.status, "made");
  assert.equal(entry.video, "/out/a-story.mp4");
  assert.equal(entry.madeAt, "2026-12-10T13:00:00.000Z");
});

test("marking a reel failed keeps the reason and stays failed", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, reelStory);

  await markReel(dir, "a-story", { status: "failed", error: "render crashed" });

  const [entry] = await listReelQueue(dir);
  assert.equal(entry.status, "failed");
  assert.equal(entry.error, "render crashed");
});

test("marking a reel that was never queued says where it looked", async () => {
  const dir = await queueDir();

  await assert.rejects(markReel(dir, "ghost", { status: "made", video: "x.mp4" }), /not in the reels queue: ghost/);
});

test("only pending reels whose page is live are due", async () => {
  const dir = await queueDir();
  await enqueueReel(dir, { ...reelStory, slug: "live" });
  await enqueueReel(dir, { ...reelStory, slug: "not-yet" });
  await enqueueReel(dir, { ...reelStory, slug: "done" });
  await markReel(dir, "done", { status: "made", video: "x.mp4" });

  const due: ReelQueueEntry[] = await dueReels(dir, async (url) => url.endsWith("/live"));

  assert.deepEqual(due.map((e) => e.slug), ["live"]);
});

test("a published story can be queued as a reel by name, using its title", async () => {
  const dir = await queueDir();
  const content = await contentWith("status: published\ntitle: Already Out\n");

  const result = await queuePublishedReel(content, dir, "news", "a-story", "https://sandboxdaily.online");

  assert.deepEqual(result, { queued: true });
  assert.equal((await listReelQueue(dir))[0].title, "Already Out");
});

test("a story still waiting for review cannot be queued as a reel", async () => {
  const dir = await queueDir();
  const content = await contentWith("status: pending\ntitle: Not yet\n");

  const result = await queuePublishedReel(content, dir, "news", "a-story", "https://sandboxdaily.online");

  assert.deepEqual(result, { queued: false, reason: "news/a-story is pending, not published" });
});
