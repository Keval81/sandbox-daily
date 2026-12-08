import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const run = promisify(execFile);

/**
 * Exercises the real git path — staging, committing, pushing to a remote —
 * against a disposable repo. The unit tests cover which paths get staged; this
 * covers whether the commands actually work and, crucially, that unrelated
 * work in progress is left alone.
 */
const buildRepo = async () => {
  const root = await mkdtemp(path.join(tmpdir(), "sd-publish-"));
  const remote = path.join(root, "remote.git");
  const work = path.join(root, "work");

  await run("git", ["init", "--bare", "--initial-branch=main", remote]);
  await run("git", ["clone", remote, work]);
  await run("git", ["config", "user.email", "test@example.com"], { cwd: work });
  await run("git", ["config", "user.name", "Test"], { cwd: work });

  await mkdir(path.join(work, "src/content/news"), { recursive: true });
  await mkdir(path.join(work, "public/images/articles"), { recursive: true });
  await writeFile(path.join(work, "README.md"), "seed\n");
  await run("git", ["add", "-A"], { cwd: work });
  await run("git", ["commit", "-m", "seed"], { cwd: work });
  await run("git", ["push", "origin", "main"], { cwd: work });

  return { root, remote, work };
};

import { publishArticle } from "./publish";

const publishIn = (work: string, ...args: [string, string, string, string]) =>
  publishArticle(...args, work);

test("publishing an approved article commits it and pushes it to the remote", async () => {
  const { work, remote } = await buildRepo();
  await writeFile(path.join(work, "src/content/news/2026-08-02-a-story.md"), "---\ntitle: A story\n---\nbody\n");
  await writeFile(path.join(work, "public/images/articles/a-story.png"), "png");

  const result = await publishIn(work, "news", "2026-08-02-a-story.md", "a-story", "A story");
  assert.equal(result.ok, true, `publish failed: ${result.error}`);
  assert.ok(result.commit, "expected a commit sha");

  const remoteFiles = await run("git", ["ls-tree", "-r", "--name-only", "main"], { cwd: remote });
  assert.match(remoteFiles.stdout, /src\/content\/news\/2026-08-02-a-story\.md/);
  assert.match(remoteFiles.stdout, /public\/images\/articles\/a-story\.png/);

  const subject = await run("git", ["log", "-1", "--format=%s", "main"], { cwd: remote });
  assert.match(subject.stdout, /^content: publish 'A story'/);
});

test("unrelated work in progress is never swept into the publish commit", async () => {
  const { work, remote } = await buildRepo();
  await writeFile(path.join(work, "src/content/news/2026-08-02-b-story.md"), "---\ntitle: B\n---\nbody\n");
  // The repo routinely carries these: a refreshed snapshot, a half-edited file.
  await writeFile(path.join(work, "README.md"), "seed\nHALF-FINISHED EDIT\n");
  await writeFile(path.join(work, "src/content/news/2026-08-02-not-approved.md"), "---\ntitle: Draft\n---\n");

  const result = await publishIn(work, "news", "2026-08-02-b-story.md", "b-story", "B");
  assert.equal(result.ok, true, `publish failed: ${result.error}`);

  const files = await run("git", ["show", "--name-only", "--format=", "main"], { cwd: remote });
  assert.match(files.stdout, /2026-08-02-b-story\.md/);
  assert.doesNotMatch(files.stdout, /README\.md/, "an unrelated edit was published");
  assert.doesNotMatch(files.stdout, /not-approved/, "an unapproved draft was published");

  const readme = await readFile(path.join(work, "README.md"), "utf-8");
  assert.match(readme, /HALF-FINISHED EDIT/, "the working tree edit should survive untouched");
});

test("approving a second time reports already-published instead of failing", async () => {
  const { work } = await buildRepo();
  await writeFile(path.join(work, "src/content/news/2026-08-02-c.md"), "---\ntitle: C\n---\nbody\n");
  const first = await publishIn(work, "news", "2026-08-02-c.md", "c", "C");
  assert.equal(first.ok, true);
  const second = await publishIn(work, "news", "2026-08-02-c.md", "c", "C");
  assert.equal(second.ok, true);
  assert.equal(second.alreadyPublished, true);
});

test("a remote that has moved on is rebased onto, not failed", async () => {
  const { work, remote, root } = await buildRepo();

  // Someone else pushes first — the everyday case when the pipeline commits.
  const other = path.join(root, "other");
  await run("git", ["clone", remote, other]);
  await run("git", ["config", "user.email", "other@example.com"], { cwd: other });
  await run("git", ["config", "user.name", "Other"], { cwd: other });
  await writeFile(path.join(other, "elsewhere.txt"), "meanwhile\n");
  await run("git", ["add", "-A"], { cwd: other });
  await run("git", ["commit", "-m", "other work"], { cwd: other });
  await run("git", ["push", "origin", "main"], { cwd: other });

  await writeFile(path.join(work, "src/content/news/2026-08-02-d.md"), "---\ntitle: D\n---\nbody\n");
  const result = await publishIn(work, "news", "2026-08-02-d.md", "d", "D");

  assert.equal(result.ok, true, `publish failed: ${result.error}`);
  assert.equal(result.rebased, true, "expected the rebase retry to have run");
  const files = await run("git", ["ls-tree", "-r", "--name-only", "main"], { cwd: remote });
  assert.match(files.stdout, /2026-08-02-d\.md/);
  assert.match(files.stdout, /elsewhere\.txt/, "the other author's work must survive");
});

const SNAPSHOT = "src/lib/radar/events.snapshot.json";
const feed = (generatedAt: string, events: unknown[] = [{ title: "A headline" }]) =>
  JSON.stringify({ generated_at: generatedAt, events });

const repoWithSnapshot = async () => {
  const built = await buildRepo();
  await mkdir(path.join(built.work, "src/lib/radar"), { recursive: true });
  await writeFile(path.join(built.work, SNAPSHOT), feed("2026-12-02T15:00:00.000Z"));
  await run("git", ["add", "--", SNAPSHOT], { cwd: built.work });
  await run("git", ["commit", "-m", "snapshot"], { cwd: built.work });
  await run("git", ["push", "origin", "main"], { cwd: built.work });
  const live = path.join(built.root, "events.json");
  return { ...built, live };
};

test("publishing carries a fresh radar snapshot so the live wire never goes stale", async () => {
  const { work, remote, live } = await repoWithSnapshot();
  await writeFile(live, feed("2026-12-08T09:00:00.000Z"));
  await writeFile(path.join(work, "src/content/news/2026-12-08-e.md"), "---\ntitle: E\n---\nbody\n");

  const result = await publishArticle("news", "2026-12-08-e.md", "e", "E", work, live);
  assert.equal(result.ok, true, `publish failed: ${result.error}`);

  const shipped = await run("git", ["show", `main:${SNAPSHOT}`], { cwd: remote });
  assert.match(shipped.stdout, /2026-12-08T09:00:00\.000Z/);
});

test("a missing or empty live feed leaves the committed snapshot alone and still publishes", async () => {
  const { work, remote, live } = await repoWithSnapshot();
  await writeFile(live, feed("2026-12-08T09:00:00.000Z", []));
  await writeFile(path.join(work, "src/content/news/2026-12-08-f.md"), "---\ntitle: F\n---\nbody\n");

  const result = await publishArticle("news", "2026-12-08-f.md", "f", "F", work, live);
  assert.equal(result.ok, true, `publish failed: ${result.error}`);

  const shipped = await run("git", ["show", `main:${SNAPSHOT}`], { cwd: remote });
  assert.match(shipped.stdout, /2026-12-02T15:00:00\.000Z/);
});

test("re-approving does not make a snapshot-only commit", async () => {
  const { work, live } = await repoWithSnapshot();
  await writeFile(live, feed("2026-12-08T09:00:00.000Z"));
  await writeFile(path.join(work, "src/content/news/2026-12-08-g.md"), "---\ntitle: G\n---\nbody\n");
  await publishArticle("news", "2026-12-08-g.md", "g", "G", work, live);

  await writeFile(live, feed("2026-12-08T10:00:00.000Z"));
  const second = await publishArticle("news", "2026-12-08-g.md", "g", "G", work, live);
  assert.equal(second.alreadyPublished, true);
  const status = await run("git", ["status", "--porcelain"], { cwd: work });
  assert.equal(status.stdout.trim(), "");
});

test("a PNG hero goes out as a smaller webp and the article points at it", async () => {
  const { work, remote } = await buildRepo();
  const hero = await sharp({ create: { width: 3000, height: 1688, channels: 3, background: "#804020" } }).png().toBuffer();
  await writeFile(path.join(work, "public/images/articles/c-story.png"), hero);
  await writeFile(
    path.join(work, "src/content/news/2026-12-08-c-story.md"),
    '---\ntitle: C\nheroImage: "/images/articles/c-story.png"\n---\nbody\n'
  );

  const result = await publishIn(work, "news", "2026-12-08-c-story.md", "c-story", "C");
  assert.equal(result.ok, true, `publish failed: ${result.error}`);
  assert.equal(result.warning, undefined);

  const files = await run("git", ["ls-tree", "-r", "--name-only", "main"], { cwd: remote });
  assert.match(files.stdout, /public\/images\/articles\/c-story\.webp/);
  assert.doesNotMatch(files.stdout, /c-story\.png/);
  const md = await run("git", ["show", "main:src/content/news/2026-12-08-c-story.md"], { cwd: remote });
  assert.match(md.stdout, /\/images\/articles\/c-story\.webp/);
});

test("a hero that cannot be read still publishes, with a warning", async () => {
  const { work } = await buildRepo();
  await writeFile(path.join(work, "public/images/articles/d-story.png"), "not an image");
  await writeFile(
    path.join(work, "src/content/news/2026-12-08-d-story.md"),
    '---\ntitle: D\nheroImage: "/images/articles/d-story.png"\n---\nbody\n'
  );
  const result = await publishIn(work, "news", "2026-12-08-d-story.md", "d-story", "D");
  assert.equal(result.ok, true, `publish failed: ${result.error}`);
  assert.match(result.warning ?? "", /images not shrunk/);
});
