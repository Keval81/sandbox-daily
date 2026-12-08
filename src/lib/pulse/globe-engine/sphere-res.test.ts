import test from "node:test";
import assert from "node:assert/strict";
import { sphereRes } from "./sphere-res";

test("a large desktop globe on a 2x screen is drawn far above the old 360px cap while turning", () => {
  assert.ok(sphereRes({ radius: 360, dpr: 2, moving: true, budget: 1 }) >= 700);
});

test("a resting globe is drawn sharper than a turning one", () => {
  const turning = sphereRes({ radius: 360, dpr: 2, moving: true, budget: 1 });
  const resting = sphereRes({ radius: 360, dpr: 2, moving: false, budget: 1 });
  assert.ok(resting > turning);
});

test("never draws more pixels than the screen can show", () => {
  assert.equal(sphereRes({ radius: 100, dpr: 1, moving: false, budget: 1 }), 200);
});

test("a tiny globe keeps a floor so it is still a globe", () => {
  assert.equal(sphereRes({ radius: 20, dpr: 1, moving: true, budget: 1 }), 96);
});

test("a slow machine's budget lowers the turning resolution", () => {
  const full = sphereRes({ radius: 360, dpr: 2, moving: true, budget: 1 });
  const half = sphereRes({ radius: 360, dpr: 2, moving: true, budget: 0.5 });
  assert.equal(half, Math.round(full * 0.5));
});
