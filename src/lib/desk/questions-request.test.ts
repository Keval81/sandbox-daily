import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuestionsRequest, statusForQuestionError, timeLeft } from "./questions-request";

test("accepts an answer request and keeps the answers aligned", () => {
  const parsed = parseQuestionsRequest({ doc: "story.md", action: "answer", answers: ["yes", "", "no"] });
  assert.deepEqual(parsed, { doc: "story.md", action: "answer", answers: ["yes", "", "no"] });
});

test("accepts a skip request and ignores any answers sent with it", () => {
  const parsed = parseQuestionsRequest({ doc: "story.md", action: "skip", answers: ["x"] });
  assert.deepEqual(parsed, { doc: "story.md", action: "skip" });
});

test("rejects a body that is not an object, saying what was received", () => {
  assert.deepEqual(parseQuestionsRequest(null), {
    error: "expected a JSON object with doc and action, received null",
  });
  assert.deepEqual(parseQuestionsRequest("hi"), {
    error: 'expected a JSON object with doc and action, received "hi"',
  });
});

test("rejects a missing or blank doc", () => {
  assert.deepEqual(parseQuestionsRequest({ action: "skip" }), {
    error: "expected doc to be a non-empty string, received undefined",
  });
  assert.deepEqual(parseQuestionsRequest({ doc: "  ", action: "skip" }), {
    error: 'expected doc to be a non-empty string, received "  "',
  });
});

test("rejects an unknown action", () => {
  assert.deepEqual(parseQuestionsRequest({ doc: "a.md", action: "delete" }), {
    error: 'expected action to be "answer", "skip" or "take", received "delete"',
  });
});

test("rejects answers that are not an array of strings", () => {
  assert.deepEqual(parseQuestionsRequest({ doc: "a.md", action: "answer" }), {
    error: "expected answers to be an array of strings, received undefined",
  });
  assert.deepEqual(parseQuestionsRequest({ doc: "a.md", action: "answer", answers: ["ok", 2] }), {
    error: "expected answers to be an array of strings, received [\"ok\",2]",
  });
});

test("maps the already-written error to 409", () => {
  assert.equal(statusForQuestionError("already written without your view: story.md"), 409);
});

test("maps known caller mistakes to 400", () => {
  for (const message of [
    "no questions waiting for story.md",
    "questions for story.md are not ready yet",
    "expected at most 3 answers, received 4",
    'bad document name: expected a file name like story.md, received "../x"',
    "answers for story.md were not saved, nothing was resolved: disk full",
    "answers must be the editor's own words: --by cannot be an agent",
  ]) {
    assert.equal(statusForQuestionError(message), 400, message);
  }
});

test("maps anything unexpected to 500", () => {
  assert.equal(statusForQuestionError("EACCES: permission denied"), 500);
});

const now = new Date("2026-12-03T10:00:00.000Z");
const at = (ms: number): string => new Date(now.getTime() + ms).toISOString();

test("shows hours and minutes when more than an hour is left", () => {
  assert.equal(timeLeft(at(72 * 60_000), now), "1h 12m left");
});

test("shows only minutes under an hour", () => {
  assert.equal(timeLeft(at(12 * 60_000 + 30_000), now), "12m left");
});

test("says under a minute when less than 60 seconds remain", () => {
  assert.equal(timeLeft(at(59_000), now), "under a minute left");
});

test("says time is up at or past the deadline", () => {
  assert.equal(timeLeft(at(0), now), "time is up");
  assert.equal(timeLeft(at(-5_000), now), "time is up");
});

test("says the deadline is unknown when it cannot be parsed", () => {
  assert.equal(timeLeft("soon", now), "deadline unknown");
});

test("accepts a take request", () => {
  assert.deepEqual(parseQuestionsRequest({ doc: "a.md", action: "take", text: "x" }), {
    doc: "a.md",
    action: "take",
    text: "x",
  });
});

test("rejects a take whose text is not a string", () => {
  const parsed = parseQuestionsRequest({ doc: "a.md", action: "take", text: 4 });
  assert.match("error" in parsed ? parsed.error : "", /expected text to be a string/);
});

test("maps an empty take to 400", () => {
  assert.equal(statusForQuestionError("take for a.md is empty"), 400);
});
