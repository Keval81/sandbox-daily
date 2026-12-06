import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RECORDING_CAP_MS,
  canRecord,
  formatElapsed,
  hasUnsavedText,
  isTooLate,
  httpErrorMessage,
  mergeTranscript,
  networkErrorMessage,
  sendHttpErrorMessage,
  sendNetworkErrorMessage,
  takeErrorMessage,
} from "./take";

const NOW = new Date("2026-12-06T12:00:00Z");

test("canRecord is true with exactly 10 minutes left", () => {
  assert.equal(canRecord("2026-12-06T12:10:00Z", NOW), true);
});

test("canRecord is false with 9:59 left", () => {
  assert.equal(canRecord("2026-12-06T12:09:59Z", NOW), false);
});

test("canRecord is false when the deadline cannot be parsed", () => {
  assert.equal(canRecord("not a date", NOW), false);
});

test("formatElapsed renders minutes and zero-padded seconds", () => {
  assert.equal(formatElapsed(42_000), "0:42");
  assert.equal(formatElapsed(299_000), "4:59");
});

test("recording cap is five minutes", () => {
  assert.equal(RECORDING_CAP_MS, 300_000);
});

test("takeErrorMessage explains a too-late take", () => {
  assert.equal(
    takeErrorMessage(409, "already written without your view: x"),
    "Too late: this story was written without your view",
  );
});

test("takeErrorMessage passes other errors through unchanged", () => {
  assert.equal(takeErrorMessage(400, "take for a.md is empty"), "take for a.md is empty");
  assert.equal(takeErrorMessage(409, "Still transcribing your last note"), "Still transcribing your last note");
});

test("mergeTranscript replaces an empty or untouched box", () => {
  assert.equal(mergeTranscript("", null, "hello"), "hello");
  assert.equal(mergeTranscript("  \n", null, "hello"), "hello");
  assert.equal(mergeTranscript("first", "first", "second"), "second");
});

test("mergeTranscript appends after typed text instead of replacing it", () => {
  assert.equal(mergeTranscript("my note", null, "spoken"), "my note\n\nspoken");
  assert.equal(mergeTranscript("edited\n", "orig", "spoken"), "edited\n\nspoken");
});

test("hasUnsavedText is true only for text that differs from the last transcript", () => {
  assert.equal(hasUnsavedText("", null), false);
  assert.equal(hasUnsavedText("typed", null), true);
  assert.equal(hasUnsavedText("same", "same"), false);
  assert.equal(hasUnsavedText("changed", "same"), true);
});

test("networkErrorMessage speaks plainly and keeps the recording promise", () => {
  assert.equal(networkErrorMessage(), "Couldn't reach the Mac. Your recording is saved, try again.");
});

test("httpErrorMessage says what failed when the response has no readable error", () => {
  assert.equal(httpErrorMessage(413), "The server refused that upload (413). Your recording is saved, try again.");
  assert.equal(httpErrorMessage(502), "The server had a problem (502). Your recording is saved, try again.");
});

test("sendNetworkErrorMessage says the take is still on the card", () => {
  assert.equal(sendNetworkErrorMessage(), "Couldn't reach the Mac. Your take is still here, try again.");
});

test("sendHttpErrorMessage never mentions a recording", () => {
  assert.equal(sendHttpErrorMessage(502), "The server had a problem (502). Your take is still here, try again.");
  assert.equal(sendHttpErrorMessage(413), "The server refused that request (413). Your take is still here, try again.");
  assert.ok(!/recording/i.test(sendHttpErrorMessage(500)));
});

test("a set that timed out while recording reads as too late", () => {
  assert.equal(
    takeErrorMessage(400, "no questions waiting for story.md"),
    "Too late: this story was written without your view",
  );
});

test("isTooLate matches both too-late shapes and nothing else", () => {
  assert.equal(isTooLate(409, "already written without your view: x"), true);
  assert.equal(isTooLate(400, "no questions waiting for story.md"), true);
  assert.equal(isTooLate(409, "Still transcribing your last note, try again in a couple of minutes"), false);
  assert.equal(isTooLate(400, "take for a.md is empty"), false);
});
