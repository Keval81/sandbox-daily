import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  answerQuestions,
  listPendingQuestions,
  skipQuestions,
  type QuestionSet,
} from "./questions";

const NOW = new Date("2026-12-02T12:00:00.000Z");

const setup = async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "desk-questions-"));
  return {
    questions: path.join(root, "questions"),
    researchDocs: path.join(root, "research-docs"),
  };
};

const makeSet = (doc: string, overrides: Partial<QuestionSet> = {}): QuestionSet => ({
  doc,
  headline: `Headline for ${doc}`,
  summary: "Summary",
  asked_at: "2026-12-02T09:00:00.000Z",
  deadline_at: "2026-12-02T15:00:00.000Z",
  questions: ["Is it true?", "Why now?"],
  assessment: null,
  ...overrides,
});

const put = async (roots: { questions: string }, folder: "pending" | "done", set: QuestionSet) => {
  await fs.mkdir(path.join(roots.questions, folder), { recursive: true });
  await fs.writeFile(path.join(roots.questions, folder, `${set.doc}.json`), JSON.stringify(set));
};

const exists = (p: string) =>
  fs.access(p).then(
    () => true,
    () => false
  );

test("listPendingQuestions returns only ready sets, soonest deadline first", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("late.md", { deadline_at: "2026-12-02T18:00:00.000Z" }));
  await put(roots, "pending", makeSet("soon.md", { deadline_at: "2026-12-02T13:00:00.000Z" }));
  await put(roots, "pending", makeSet("generating.md", { questions: null }));
  const sets = await listPendingQuestions(roots.questions);
  assert.deepEqual(sets.map((s) => s.doc), ["soon.md", "late.md"]);
});

test("listPendingQuestions treats a missing pending folder as empty", async () => {
  const roots = await setup();
  assert.deepEqual(await listPendingQuestions(roots.questions), []);
});

test("answerQuestions writes a sidecar with only non-blank pairs and moves the set to done", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await answerQuestions(roots, "story.md", ["", "Because of the vote"], "sansan", NOW);

  const sidecar = JSON.parse(
    await fs.readFile(path.join(roots.researchDocs, "story.position.json"), "utf8")
  );
  assert.deepEqual(sidecar, {
    by: "sansan",
    origin: "questions",
    recorded_at: NOW.toISOString(),
    text: null,
    answers: [{ q: "Why now?", a: "Because of the vote" }],
  });
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), false);
  const done = JSON.parse(await fs.readFile(path.join(roots.questions, "done", "story.md.json"), "utf8"));
  assert.equal(done.resolution, "answered");
  assert.equal(done.resolved_at, NOW.toISOString());
  assert.equal(done.resolved_by, "sansan");
});

test("answerQuestions with all blank answers skips and writes no sidecar", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await answerQuestions(roots, "story.md", ["  ", ""], "sansan", NOW);
  const done = JSON.parse(await fs.readFile(path.join(roots.questions, "done", "story.md.json"), "utf8"));
  assert.equal(done.resolution, "skipped");
  assert.equal(await exists(path.join(roots.researchDocs, "story.position.json")), false);
});

test("skipQuestions moves the set to done as skipped and writes no sidecar", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await skipQuestions(roots, "story.md", "sansan", NOW);
  const done = JSON.parse(await fs.readFile(path.join(roots.questions, "done", "story.md.json"), "utf8"));
  assert.equal(done.resolution, "skipped");
  assert.equal(done.resolved_by, "sansan");
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), false);
  assert.equal(await exists(path.join(roots.researchDocs, "story.position.json")), false);
});

test("answering a set that is already in done rejects and writes no sidecar", async () => {
  const roots = await setup();
  await put(roots, "done", makeSet("story.md", { resolution: "timed-out" }));
  await assert.rejects(
    answerQuestions(roots, "story.md", ["a", "b"], "sansan", NOW),
    /already written without your view: story\.md/
  );
  assert.equal(await exists(path.join(roots.researchDocs, "story.position.json")), false);
});

test("an unknown doc rejects with no questions waiting", async () => {
  const roots = await setup();
  await assert.rejects(
    answerQuestions(roots, "nope.md", ["a"], "sansan", NOW),
    /no questions waiting for nope\.md/
  );
  await assert.rejects(skipQuestions(roots, "nope.md", "sansan", NOW), /no questions waiting for nope\.md/);
});

test("more answers than questions rejects and leaves the set pending", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await assert.rejects(
    answerQuestions(roots, "story.md", ["a", "b", "c"], "sansan", NOW),
    /expected at most 2 answers, received 3/
  );
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), true);
});

test("a doc name with a path separator or .. rejects as a bad document name", async () => {
  const roots = await setup();
  for (const doc of ["../x.md", "a/b.md", "..", "a\\b.md", ""]) {
    await assert.rejects(answerQuestions(roots, doc, ["a"], "sansan", NOW), /bad document name/);
    await assert.rejects(skipQuestions(roots, doc, "sansan", NOW), /bad document name/);
  }
});

test("a set still being generated cannot be answered but can be skipped", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md", { questions: null }));
  await assert.rejects(
    answerQuestions(roots, "story.md", ["a"], "sansan", NOW),
    /questions for story\.md are not ready yet/
  );
  await skipQuestions(roots, "story.md", "sansan", NOW);
  assert.equal(await exists(path.join(roots.questions, "done", "story.md.json")), true);
});
