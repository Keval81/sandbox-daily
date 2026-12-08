import { test } from "node:test";
import assert from "node:assert/strict";
import { ARRIVAL_SKIP, arrivalFrames } from "./arrival";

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

test("leaves out illustrations the editor has kept off the curtain", () => {
  const skipped = `/images/articles/${ARRIVAL_SKIP[0]}-abc123.webp`;
  const articles = [{ heroImage: "/a.webp" }, { heroImage: skipped }, { heroImage: "/b.webp" }];
  assert.deepEqual(arrivalFrames(articles, 8), ["/a.webp", "/b.webp"]);
});
