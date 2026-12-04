import { test } from "node:test";
import assert from "node:assert/strict";
import {
  llToVec, qaxis, qnorm, qmul, qmat, qFromUnit, qslerp, projectVec,
  terrainFade, TERRAIN_FADE_MS, turntable, aimAt, clampPitch, yawDelta, MAX_PITCH,
} from "./globe-engine/math";

const near = (a: number, b: number, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) < eps, `expected ${b}, got ${a}`);

const length = (v: number[]) => Math.hypot(...v);

test("maps 0,0 to the unit vector facing the prime meridian", () => {
  const [x, y, z] = llToVec(0, 0);
  near(x, 1); near(y, 0); near(z, 0);
});

test("maps the north pole to +Y", () => {
  const [x, y, z] = llToVec(90, 0);
  near(x, 0); near(y, 1); near(z, 0);
});

test("negates Z so east stays east and the map does not mirror", () => {
  const [, , z] = llToVec(0, 90);
  near(z, -1);
});

test("always returns a unit vector", () => {
  for (const [lat, lon] of [[51.5, -0.13], [-33.9, 151.2], [35.7, 139.7]]) {
    near(length(llToVec(lat, lon)), 1, 1e-12);
  }
});

test("normalises a quaternion to unit length", () => {
  near(length(qnorm([3, 0, 0, 4])), 1, 1e-12);
});

test("normalising a zero quaternion does not divide by zero", () => {
  const q = qnorm([0, 0, 0, 0]);
  assert.ok(q.every(Number.isFinite));
});

test("multiplying by the identity quaternion changes nothing", () => {
  const q = qnorm([0.2, 0.5, 0.1, 0.8]);
  const r = qmul(q, [0, 0, 0, 1]);
  q.forEach((v, i) => near(r[i], v, 1e-12));
});

test("a quarter turn about Y sends +X to -Z", () => {
  const m = qmat(qaxis(0, 1, 0, Math.PI / 2));
  const x = m[0] * 1 + m[1] * 0 + m[2] * 0;
  const z = m[6] * 1 + m[7] * 0 + m[8] * 0;
  near(x, 0, 1e-12); near(z, -1, 1e-12);
});

test("builds the rotation that carries one unit vector onto another", () => {
  const a = llToVec(12, 40);
  const b: [number, number, number] = [0, 0, 1];
  const m = qmat(qFromUnit(a, b));
  const out = [
    m[0] * a[0] + m[1] * a[1] + m[2] * a[2],
    m[3] * a[0] + m[4] * a[1] + m[5] * a[2],
    m[6] * a[0] + m[7] * a[1] + m[8] * a[2],
  ];
  out.forEach((v, i) => near(v, b[i], 1e-9));
});

test("handles the antipodal case without producing NaN", () => {
  const q = qFromUnit([1, 0, 0], [-1, 0, 0]);
  assert.ok(q.every(Number.isFinite));
  near(length(q), 1, 1e-12);
});

test("slerp at t=0 and t=1 returns the endpoints", () => {
  const a = qnorm([0, 0, 0, 1]);
  const b = qnorm(qaxis(0, 1, 0, 1.2));
  qslerp(a, b, 0).forEach((v, i) => near(v, a[i], 1e-9));
  qslerp(a, b, 1).forEach((v, i) => near(v, b[i], 1e-9));
});

test("slerp stays on the unit sphere at the midpoint", () => {
  const a = qnorm([0, 0, 0, 1]);
  const b = qnorm(qaxis(1, 0, 0, 2.4));
  near(length(qslerp(a, b, 0.5)), 1, 1e-9);
});

test("slerp takes the short way round when the endpoints are opposed in sign", () => {
  const a = qnorm([0, 0, 0, 1]);
  const b: [number, number, number, number] = [0, 0, 0, -1];
  const mid = qslerp(a, b, 0.5);
  assert.ok(Math.abs(mid[3]) > 0.99, "should barely move — these are the same orientation");
});

test("projects the facing point to the centre of the viewport, in front", () => {
  const m = qmat([0, 0, 0, 1]);
  const [sx, sy, vz] = projectVec([0, 0, 1], m, 200, 150, 100);
  near(sx, 200); near(sy, 150);
  assert.ok(vz > 0, "should be on the near side");
});

test("reports a point on the far side of the globe as behind", () => {
  const m = qmat([0, 0, 0, 1]);
  const [, , vz] = projectVec([0, 0, -1], m, 200, 150, 100);
  assert.ok(vz < 0);
});

test("screen Y is inverted, because canvas Y grows downward", () => {
  const m = qmat([0, 0, 0, 1]);
  const [, sy] = projectVec([0, 1, 0], m, 200, 150, 100);
  near(sy, 50); // 150 - 1*100
});

// --- terrain fade-in -------------------------------------------------------
// The canvas is revealed on the first drawn frame now, with a flat-shaded
// sphere standing in until the 440KB of terrain arrives. Swapping the two on
// one frame pops; this ramps the textured sphere in over the flat one.

test("terrain is fully hidden before it has arrived", () => {
  assert.equal(terrainFade(1000, null), 0);
});

test("terrain is fully opaque once the ramp has elapsed", () => {
  assert.equal(terrainFade(2000, 1000), 1);
});

test("terrain is half faded in at the midpoint of the ramp", () => {
  assert.equal(terrainFade(1000 + TERRAIN_FADE_MS / 2, 1000), 0.5);
});

test("a clock that jumps backwards never produces a negative alpha", () => {
  // performance.now() is monotonic, but the arrival stamp is set on another
  // task; a defensive clamp costs nothing and a negative alpha throws.
  assert.equal(terrainFade(900, 1000), 0);
});

test("turntable keeps the north pole on the vertical centre line at any yaw and pitch", () => {
  for (const yaw of [-3, -1.2, 0, 0.7, 2.9]) {
    for (const pitch of [-1.1, -0.4, 0, 0.5, 1.1]) {
      const [sx, sy] = projectVec([0, 1, 0], qmat(turntable(yaw, pitch)), 0, 0, 1);
      assert.ok(Math.abs(sx) < 1e-9, `north pole drifted sideways at yaw ${yaw}, pitch ${pitch}`);
      assert.ok(sy < 0, "north pole should sit in the upper half of the screen");
    }
  }
});

test("aimAt turns a place to face the reader, a little above centre", () => {
  for (const [lat, lon] of [[8, 22], [51.5, -0.1], [-33.9, 151.2], [35.7, 139.7]] as const) {
    const { yaw, pitch } = aimAt(lat, lon);
    const [sx, sy, vz] = projectVec(llToVec(lat, lon), qmat(turntable(yaw, pitch)), 0, 0, 1);
    assert.ok(Math.abs(sx) < 1e-6, `${lat},${lon} is off-centre horizontally`);
    assert.ok(vz > 0.9, `${lat},${lon} is not facing the reader`);
    assert.ok(sy < 0 && sy > -0.3, `${lat},${lon} should sit slightly above centre`);
  }
});

test("aimAt never tips the globe past the pitch limit, even for the poles", () => {
  assert.ok(Math.abs(aimAt(89, 0).pitch) <= MAX_PITCH);
  assert.ok(Math.abs(aimAt(-89, 0).pitch) <= MAX_PITCH);
});

test("clampPitch holds the tilt inside the limit", () => {
  assert.equal(clampPitch(5), MAX_PITCH);
  assert.equal(clampPitch(-5), -MAX_PITCH);
  assert.equal(clampPitch(0.3), 0.3);
});

test("yawDelta takes the short way round", () => {
  assert.ok(Math.abs(yawDelta(3.1, -3.1) - (2 * Math.PI - 6.2)) < 1e-9);
  assert.ok(Math.abs(yawDelta(0.2, 0.5) - 0.3) < 1e-9);
});
