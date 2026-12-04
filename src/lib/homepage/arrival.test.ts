import { test } from "node:test";
import assert from "node:assert/strict";
import { arrivalFrames } from "./arrival";

test("takes the first illustrations in order, up to the limit", () => {
  const articles = [{ heroImage: "/a.png" }, { heroImage: "/b.png" }, { heroImage: "/c.png" }];
  assert.deepEqual(arrivalFrames(articles, 2), ["/a.png", "/b.png"]);
});

test("skips articles without art and never repeats an illustration", () => {
  const articles = [{ heroImage: "/a.png" }, {}, { heroImage: "/a.png" }, { heroImage: "/b.png" }];
  assert.deepEqual(arrivalFrames(articles, 8), ["/a.png", "/b.png"]);
});

test("returns nothing when no article has art", () => {
  assert.deepEqual(arrivalFrames([{}, {}], 8), []);
});
