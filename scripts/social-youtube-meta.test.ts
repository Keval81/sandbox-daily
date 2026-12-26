import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { videoResource } from "./social-youtube-meta.mjs";

describe("videoResource", () => {
  it("adds #shorts to a title that lacks it and defaults to private", () => {
    const body = videoResource({ title: "United are bottom", description: " Story " });
    assert.deepEqual([body.snippet.title, body.snippet.description], ["United are bottom #shorts", "Story"]);
    assert.deepEqual(body.status, { privacyStatus: "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: false });
  });
  it("leaves a title that already carries #shorts alone", () => {
    assert.equal(videoResource({ title: "A #Shorts", description: "" }).snippet.title, "A #Shorts");
  });
  it("refuses a title over YouTube's 100 characters", () => {
    assert.throws(() => videoResource({ title: "x".repeat(95), description: "" }), /limited to 100/);
  });
  it("refuses an empty title and an unknown privacy", () => {
    assert.throws(() => videoResource({ title: " ", description: "" }), /title is required/);
    assert.throws(() => videoResource({ title: "A", description: "", privacy: "open" }), /Unknown privacy/);
  });
});
