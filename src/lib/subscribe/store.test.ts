import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { recordSubscriber } from "./store";

const saved = {
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_PUBLISHABLE_KEY,
};

const restore = (name: string, value: string | undefined) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pk_test";
});

afterEach(() => {
  restore("SUPABASE_URL", saved.url);
  restore("SUPABASE_PUBLISHABLE_KEY", saved.key);
});

const respond = (status: number): typeof fetch => async () => new Response(null, { status });

test("posts a plain insert to the subscribers table", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fake: typeof fetch = async (input, init) => {
    seen = { url: String(input), init: init ?? {} };
    return new Response(null, { status: 201 });
  };

  assert.equal(await recordSubscriber("a@b.co", "tech", fake), "ok");
  assert.equal(seen?.url, "https://example.supabase.test/rest/v1/subscribers");
  assert.equal(seen?.init.method, "POST");
  assert.equal(seen?.init.body, JSON.stringify({ email: "a@b.co", source: "tech" }));
  assert.equal(seen?.init.cache, "no-store");
  assert.ok(seen?.init.signal instanceof AbortSignal);
  assert.deepEqual(seen?.init.headers, {
    apikey: "pk_test",
    "Content-Type": "application/json",
    Prefer: "return=minimal",
  });
});

test("treats a 409 unique violation as a duplicate", async () => {
  assert.equal(await recordSubscriber("a@b.co", "home", respond(409)), "duplicate");
});

test("reports any other failure status as unavailable", async () => {
  for (const status of [400, 401, 404, 500, 503]) {
    assert.equal(await recordSubscriber("a@b.co", "home", respond(status)), "unavailable");
  }
});

test("reports a network error as unavailable", async () => {
  const boom: typeof fetch = async () => {
    throw new Error("socket hang up");
  };
  assert.equal(await recordSubscriber("a@b.co", "home", boom), "unavailable");
});

test("reports missing configuration as unavailable without calling out", async () => {
  delete process.env.SUPABASE_URL;
  let called = false;
  const fake: typeof fetch = async () => {
    called = true;
    return new Response(null, { status: 201 });
  };
  assert.equal(await recordSubscriber("a@b.co", "home", fake), "unavailable");
  assert.equal(called, false);
});
