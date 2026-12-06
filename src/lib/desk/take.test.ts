import { test } from "node:test";
import assert from "node:assert/strict";
import { RECORDING_CAP_MS, canRecord, formatElapsed, takeErrorMessage } from "./take";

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
