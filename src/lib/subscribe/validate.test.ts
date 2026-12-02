import test from "node:test";
import assert from "node:assert/strict";
import { readSubscribeBody } from "./validate";

test("trims and lowercases the email and defaults the source to home", () => {
  assert.deepEqual(readSubscribeBody({ email: "  Reader@Example.COM " }), {
    email: "reader@example.com",
    source: "home",
  });
});

test("accepts each known source", () => {
  for (const source of ["home", "news", "tech", "sport", "features"]) {
    assert.deepEqual(readSubscribeBody({ email: "a@b.co", source }), {
      email: "a@b.co",
      source,
    });
  }
});

test("rejects a source that is present but unknown", () => {
  assert.deepEqual(readSubscribeBody({ email: "a@b.co", source: "weather" }), {
    error: "bad source",
  });
  assert.deepEqual(readSubscribeBody({ email: "a@b.co", source: 3 }), {
    error: "bad source",
  });
});

test("rejects emails with the wrong shape", () => {
  for (const email of ["bad", "a@b", "a b@c.de", "@b.co", "a@@b.co", "a@b.", ""]) {
    assert.deepEqual(readSubscribeBody({ email }), { error: "bad email" }, email);
  }
});

test("rejects emails outside 6 to 254 characters", () => {
  assert.deepEqual(readSubscribeBody({ email: "a@b.c" }), { error: "bad email" });
  const long = `${"a".repeat(250)}@b.co`;
  assert.deepEqual(readSubscribeBody({ email: long }), { error: "bad email" });
  assert.deepEqual(readSubscribeBody({ email: `${"a".repeat(248)}@b.co` }), {
    email: `${"a".repeat(248)}@b.co`,
    source: "home",
  });
});

test("rejects a missing, non-string or non-object body", () => {
  for (const body of [null, undefined, "x", 4, [], { email: 4 }, {}]) {
    assert.deepEqual(readSubscribeBody(body), { error: "bad email" });
  }
});

test("flags a filled honeypot as a bot, even with a valid email", () => {
  assert.deepEqual(readSubscribeBody({ email: "a@b.co", website: "http://spam" }), {
    error: "bot",
  });
});

test("ignores an empty or non-string honeypot", () => {
  assert.deepEqual(readSubscribeBody({ email: "a@b.co", website: "" }), {
    email: "a@b.co",
    source: "home",
  });
  assert.deepEqual(readSubscribeBody({ email: "a@b.co", website: 0 }), {
    email: "a@b.co",
    source: "home",
  });
});
