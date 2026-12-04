import { test } from "node:test";
import assert from "node:assert/strict";
import { INK, classifyTexel, inkTone } from "./globe-engine/palette";

test("deep blue water is classed as sea", () => {
  assert.equal(classifyTexel(8, 22, 60), "sea");
});

test("bright low-saturation texels are classed as ice", () => {
  assert.equal(classifyTexel(235, 238, 240), "ice");
});

test("green-dominant land is classed as forest", () => {
  assert.equal(classifyTexel(40, 78, 30), "forest");
});

test("warm dry land is classed as desert", () => {
  assert.equal(classifyTexel(190, 160, 110), "desert");
});

test("every class maps to a lit tone and a darker shadow tone", () => {
  for (const kind of ["sea", "ice", "forest", "desert"] as const) {
    const lit = inkTone(kind, false);
    const shadow = inkTone(kind, true);
    const sum = (c: readonly number[]) => c[0] + c[1] + c[2];
    assert.ok(sum(shadow) < sum(lit), `${kind} shadow should be darker than lit`);
  }
});

test("the palette stays inside the print colours: no saturated blue anywhere", () => {
  for (const tone of Object.values(INK)) {
    const [r, , b] = tone;
    assert.ok(b - r < 40, `tone ${tone.join(",")} reads as photographic blue`);
  }
});
