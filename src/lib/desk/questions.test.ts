import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  answerQuestions,
  claimResolution,
  getPendingQuestions,
  listPendingQuestions,
  listUnreadableQuestions,
  sendTake,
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

const readBytes = (p: string) => fs.readFile(p, "utf8");
const sidecarPath = (roots: { researchDocs: string }) => path.join(roots.researchDocs, "story.position.json");
const donePathFor = (roots: { questions: string }) => path.join(roots.questions, "done", "story.md.json");
const pendingPathFor = (roots: { questions: string }) => path.join(roots.questions, "pending", "story.md.json");

test("a set in both folders rejects answer and skip, writes no sidecar and leaves done untouched", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await put(roots, "done", makeSet("story.md", { resolution: "timed-out", resolved_at: NOW.toISOString() }));
  const before = await readBytes(donePathFor(roots));
  await assert.rejects(answerQuestions(roots, "story.md", ["a", "b"], "sansan", NOW), /already written without your view: story\.md/);
  await assert.rejects(skipQuestions(roots, "story.md", "sansan", NOW), /already written without your view: story\.md/);
  assert.equal(await exists(sidecarPath(roots)), false);
  assert.equal(await readBytes(donePathFor(roots)), before);
  assert.equal(await exists(pendingPathFor(roots)), true);
});

test("a stale done record (older than 60s) next to pending removes the leftover pending file", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await put(roots, "done", makeSet("story.md", { resolution: "timed-out", resolved_at: "2026-12-02T11:58:00.000Z" }));
  await assert.rejects(answerQuestions(roots, "story.md", ["a"], "sansan", NOW), /already written without your view/);
  assert.equal(await exists(pendingPathFor(roots)), false);
});

test("a fresh done record next to pending leaves pending alone", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await put(roots, "done", makeSet("story.md", { resolution: "timed-out", resolved_at: "2026-12-02T11:59:30.000Z" }));
  await assert.rejects(skipQuestions(roots, "story.md", "sansan", NOW), /already written without your view/);
  assert.equal(await exists(pendingPathFor(roots)), true);
});

test("a second answer after a first rejects and the first sidecar is unchanged", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await answerQuestions(roots, "story.md", ["first", ""], "sansan", NOW);
  const before = await readBytes(sidecarPath(roots));
  await assert.rejects(
    answerQuestions(roots, "story.md", ["second", ""], "sansan", new Date("2026-12-02T12:05:00.000Z")),
    /already written without your view: story\.md/
  );
  assert.equal(await readBytes(sidecarPath(roots)), before);
});

test("claimResolution refuses to replace an existing done record", async () => {
  const roots = await setup();
  await claimResolution(roots.questions, "story.md", makeSet("story.md", { resolution: "skipped" }));
  await assert.rejects(
    claimResolution(roots.questions, "story.md", makeSet("story.md", { resolution: "timed-out" })),
    /already written without your view: story\.md/
  );
  const kept = JSON.parse(await readBytes(donePathFor(roots)));
  assert.equal(kept.resolution, "skipped");
});

test("a failed sidecar write releases the claim and leaves pending in place", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await fs.writeFile(roots.researchDocs, "not a folder");
  await assert.rejects(
    answerQuestions(roots, "story.md", ["a", "b"], "sansan", NOW),
    /answers for story\.md were not saved/
  );
  assert.equal(await exists(donePathFor(roots)), false);
  assert.equal(await exists(pendingPathFor(roots)), true);
});

test("a question file with the wrong shape rejects with what was expected and received", async () => {
  const roots = await setup();
  await fs.mkdir(path.join(roots.questions, "pending"), { recursive: true });
  await fs.writeFile(
    path.join(roots.questions, "pending", "bad.md.json"),
    JSON.stringify({ doc: "bad.md", headline: 3, asked_at: "x", deadline_at: "y", questions: null })
  );
  await assert.rejects(
    getPendingQuestions(roots.questions, "bad.md"),
    /could not read question file .*bad\.md\.json: expected headline to be a string, received number/
  );
});

test("answering or skipping with a blank by is rejected and resolves nothing", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  for (const by of ["", "   "]) {
    await assert.rejects(answerQuestions(roots, "story.md", ["a"], by, NOW), /by is required: who gave these answers/);
    await assert.rejects(skipQuestions(roots, "story.md", by, NOW), /by is required: who gave these answers/);
  }
  assert.equal((await listPendingQuestions(roots.questions)).length, 1);
});

test("one unreadable pending file is skipped by the listing and reported separately", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("good.md"));
  const bad = path.join(roots.questions, "pending", "bad.md.json");
  await fs.writeFile(bad, "{not json");
  await fs.writeFile(path.join(roots.questions, "pending", "shape.md.json"), JSON.stringify({ doc: 1 }));
  assert.deepEqual((await listPendingQuestions(roots.questions)).map((s) => s.doc), ["good.md"]);
  assert.deepEqual(await listUnreadableQuestions(roots.questions), [
    bad,
    path.join(roots.questions, "pending", "shape.md.json"),
  ]);
});

test("listUnreadableQuestions treats a missing pending folder as empty", async () => {
  const roots = await setup();
  assert.deepEqual(await listUnreadableQuestions(roots.questions), []);
});

test("an agent cannot give answers, and nothing is resolved", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await assert.rejects(
    answerQuestions(roots, "story.md", ["yes", ""], " Agent:relay ", NOW),
    /^Error: answers must be the editor's own words: --by cannot be an agent$/
  );
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), true);
  assert.equal(await exists(path.join(roots.questions, "done", "story.md.json")), false);
  assert.equal(await exists(path.join(roots.researchDocs, "story.position.json")), false);
});

test("an agent may relay a skip, through skipQuestions or all-blank answers", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("a.md"));
  await put(roots, "pending", makeSet("b.md"));
  await skipQuestions(roots, "a.md", "agent:relay", NOW);
  await answerQuestions(roots, "b.md", ["", " "], "agent:relay", NOW);
  for (const doc of ["a.md", "b.md"]) {
    const done = JSON.parse(await fs.readFile(path.join(roots.questions, "done", `${doc}.json`), "utf8"));
    assert.equal(done.resolution, "skipped");
    assert.equal(done.resolved_by, "agent:relay");
  }
});

test("sendTake writes the transcript as the position text and resolves the set as answered", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await sendTake(roots, "story.md", "My take.", "sansan", NOW);

  const sidecar = JSON.parse(await fs.readFile(path.join(roots.researchDocs, "story.position.json"), "utf8"));
  assert.deepEqual(sidecar, {
    by: "sansan",
    origin: "questions",
    recorded_at: NOW.toISOString(),
    text: "My take.",
    answers: null,
  });
  const done = JSON.parse(await fs.readFile(path.join(roots.questions, "done", "story.md.json"), "utf8"));
  assert.equal(done.resolution, "answered");
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), false);
});

test("sendTake trims the take before saving", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await sendTake(roots, "story.md", "  My take.  ", "sansan", NOW);
  const sidecar = JSON.parse(await fs.readFile(path.join(roots.researchDocs, "story.position.json"), "utf8"));
  assert.equal(sidecar.text, "My take.");
});

test("sendTake refuses a blank take instead of skipping", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await assert.rejects(sendTake(roots, "story.md", "   ", "sansan", NOW), (error: Error) => {
    assert.ok(error.message.startsWith("take for "));
    assert.ok(error.message.endsWith("is empty"));
    return true;
  });
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), true);
  assert.equal(await exists(path.join(roots.questions, "done", "story.md.json")), false);
});

test("sendTake refuses a take from an agent", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md"));
  await assert.rejects(
    sendTake(roots, "story.md", "My take.", "agent:writer", NOW),
    /answers must be the editor's own words/
  );
});

test("sendTake reports a take that arrives after the timeout", async () => {
  const roots = await setup();
  await put(roots, "done", makeSet("story.md", { resolution: "timed-out", resolved_at: NOW.toISOString() }));
  await assert.rejects(sendTake(roots, "story.md", "My take.", "sansan", NOW), (error: Error) => {
    assert.ok(error.message.startsWith("already written without your view"));
    return true;
  });
});

test("sendTake refuses while the questions are not ready", async () => {
  const roots = await setup();
  await put(roots, "pending", makeSet("story.md", { questions: null }));
  await assert.rejects(
    sendTake(roots, "story.md", "My take.", "sansan", NOW),
    /questions for story\.md are not ready yet/
  );
  assert.equal(await exists(path.join(roots.questions, "pending", "story.md.json")), true);
});
