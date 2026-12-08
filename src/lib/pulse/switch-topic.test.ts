import test from "node:test";
import assert from "node:assert/strict";
import { switchTopic } from "./switch-topic";

const ALL = ["a", "b", "c"];
const keys = (s: Set<string>): string[] => [...s].sort();

test("with everything showing, switching one off leaves the others on", () => {
  assert.deepEqual(keys(switchTopic(new Set(), "b", ALL)), ["a", "c"]);
});

test("switching a hidden topic back on restores the unfiltered state", () => {
  assert.deepEqual(keys(switchTopic(new Set(["a", "c"]), "b", ALL)), []);
});

test("switching another one off narrows what is left", () => {
  assert.deepEqual(keys(switchTopic(new Set(["a", "c"]), "a", ALL)), ["c"]);
});

test("the last topic showing cannot be switched off", () => {
  assert.deepEqual(keys(switchTopic(new Set(["c"]), "c", ALL)), ["c"]);
});
