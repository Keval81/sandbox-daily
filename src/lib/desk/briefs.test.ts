import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { listBriefs, retryBrief } from "./briefs";
import type { Brief } from "./brief";

const tempRoot = () => fs.mkdtemp(path.join(os.tmpdir(), "desk-briefs-"));

const makeBrief = (id: string, createdAt: string, overrides: Partial<Brief> = {}): Brief => ({
  id,
  created_at: createdAt,
  created_by: "sansan",
  kind: "story",
  vertical: null,
  working_title: null,
  subject: null,
  context: "",
  position_by: null,
  sources: [],
  ...overrides,
});

const writeJson = async (file: string, value: unknown) => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value));
};

const place = async (root: string, state: string, brief: Brief) =>
  writeJson(path.join(root, state, brief.id, "brief.json"), brief);

test("lists briefs across inbox, done and errors newest first", async () => {
  const root = await tempRoot();
  await place(root, "done", makeBrief("a", "2026-01-01T00:00:00.000Z"));
  await place(root, "inbox", makeBrief("b", "2026-01-03T00:00:00.000Z"));
  await place(root, "errors", makeBrief("c", "2026-01-02T00:00:00.000Z"));

  const list = await listBriefs(root);
  assert.deepEqual(
    list.map((b) => [b.id, b.state]),
    [["b", "inbox"], ["c", "errors"], ["a", "done"]]
  );
});

test("returns an empty list when the commissions folder does not exist", async () => {
  const root = await tempRoot();
  assert.deepEqual(await listBriefs(path.join(root, "commissions")), []);
});

test("titles a brief by working title, then subject, then id", async () => {
  const root = await tempRoot();
  await place(root, "inbox", makeBrief("t1", "2026-01-03T00:00:00.000Z", { working_title: "Work", subject: "Sub" }));
  await place(root, "inbox", makeBrief("t2", "2026-01-02T00:00:00.000Z", { subject: "Sub", kind: "spotlight" }));
  await place(root, "inbox", makeBrief("t3", "2026-01-01T00:00:00.000Z"));

  const list = await listBriefs(root);
  assert.deepEqual(list.map((b) => b.title), ["Work", "Sub", "t3"]);
  assert.equal(list[1].kind, "spotlight");
});

test("carries the error message for a failed brief", async () => {
  const root = await tempRoot();
  await place(root, "errors", makeBrief("f", "2026-01-01T00:00:00.000Z"));
  await writeJson(path.join(root, "errors", "f", "error.json"), { message: "fetch failed" });

  const [item] = await listBriefs(root);
  assert.equal(item.error, "fetch failed");
});

test("carries the research doc for a finished brief", async () => {
  const root = await tempRoot();
  await place(root, "done", makeBrief("d", "2026-01-01T00:00:00.000Z"));
  await writeJson(path.join(root, "done", "d", "result.json"), { research_doc: "docs/d.md" });

  const [item] = await listBriefs(root);
  assert.equal(item.research_doc, "docs/d.md");
});

test("skips a folder whose brief.json is unreadable without throwing", async () => {
  const root = await tempRoot();
  await place(root, "inbox", makeBrief("ok", "2026-01-01T00:00:00.000Z"));
  await fs.mkdir(path.join(root, "inbox", "bad"), { recursive: true });
  await fs.writeFile(path.join(root, "inbox", "bad", "brief.json"), "{not json");
  await fs.mkdir(path.join(root, "inbox", "empty"), { recursive: true });
  await fs.mkdir(path.join(root, "inbox", ".tmp-hidden"), { recursive: true });
  await place(root, "inbox", makeBrief(".hidden", "2026-01-05T00:00:00.000Z"));

  const list = await listBriefs(root);
  assert.deepEqual(list.map((b) => b.id), ["ok"]);
});

test("retryBrief moves a failed brief back to the inbox and removes error.json", async () => {
  const root = await tempRoot();
  await place(root, "errors", makeBrief("r", "2026-01-01T00:00:00.000Z"));
  await writeJson(path.join(root, "errors", "r", "error.json"), { message: "boom" });

  await retryBrief(root, "r");

  await assert.rejects(fs.stat(path.join(root, "errors", "r")));
  await assert.rejects(fs.stat(path.join(root, "inbox", "r", "error.json")));
  await fs.stat(path.join(root, "inbox", "r", "brief.json"));
  const [item] = await listBriefs(root);
  assert.equal(item.state, "inbox");
});

test("retryBrief works when the failed folder has no error.json", async () => {
  const root = await tempRoot();
  await place(root, "errors", makeBrief("n", "2026-01-01T00:00:00.000Z"));
  await retryBrief(root, "n");
  await fs.stat(path.join(root, "inbox", "n", "brief.json"));
});

test("retryBrief rejects an unknown id", async () => {
  const root = await tempRoot();
  await assert.rejects(retryBrief(root, "nope"), { message: "no failed brief with id nope" });
});

test("retryBrief rejects an id that could leave the commissions folder", async () => {
  const root = await tempRoot();
  await assert.rejects(retryBrief(root, "../x"), { message: "bad brief id" });
  await assert.rejects(retryBrief(root, "a/b"), { message: "bad brief id" });
  await assert.rejects(retryBrief(root, ".."), { message: "bad brief id" });
});

test("retryBrief refuses when the inbox already has that id and keeps the error", async () => {
  const root = await tempRoot();
  await place(root, "errors", makeBrief("d", "2026-01-01T00:00:00.000Z"));
  await writeJson(path.join(root, "errors", "d", "error.json"), { message: "boom" });
  await place(root, "inbox", makeBrief("d", "2026-01-01T00:00:00.000Z"));

  await assert.rejects(retryBrief(root, "d"), {
    message: "cannot retry d: a brief with this id is already waiting",
  });
  await fs.stat(path.join(root, "errors", "d", "error.json"));
});

test("listBriefs skips a folder whose brief.json is a directory", async () => {
  const root = await tempRoot();
  await place(root, "inbox", makeBrief("ok", "2026-01-01T00:00:00.000Z"));
  await fs.mkdir(path.join(root, "inbox", "weird", "brief.json"), { recursive: true });

  const list = await listBriefs(root);
  assert.deepEqual(list.map((b) => b.id), ["ok"]);
});
