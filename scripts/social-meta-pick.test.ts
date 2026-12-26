import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";
import { failedLines, instagramCaption, pickPage, retryUnlessAmbiguous } from "./social-meta-pick.mjs";

const sandbox = { id: "1", name: "Sandbox Daily", instagram_business_account: { id: "9", username: "sandbox.daily.social" } };

describe("pickPage", () => {
  it("returns the Sandbox Daily Page and its Instagram account", () => {
    assert.deepEqual(pickPage([{ id: "2", name: "Hashtag Predict" }, sandbox]), { pageId: "1", pageName: "Sandbox Daily", igUserId: "9", igUsername: "sandbox.daily.social" });
  });
  it("names the Pages it can see when Sandbox Daily is missing", () => {
    assert.throws(() => pickPage([{ id: "2", name: "Hashtag Predict" }]), /found 0.*Hashtag Predict/);
  });
  it("refuses when no Sandbox Daily Instagram account is linked or assigned", () => {
    assert.throws(() => pickPage([{ id: "1", name: "Sandbox Daily" }], [{ id: "7", username: "digital.inroads" }]), /No Sandbox Daily Instagram/);
  });
  it("falls back to the Instagram account assigned to the system user", () => {
    const picked = pickPage([{ id: "1", name: "Sandbox Daily" }], [{ id: "7", username: "digital.inroads" }, { id: "9", username: "sandbox.daily.social" }]);
    assert.deepEqual([picked.igUserId, picked.igUsername], ["9", "sandbox.daily.social"]);
  });
});

describe("instagramCaption", () => {
  it("adds the link-in-bio line after the story link", () => {
    assert.equal(instagramCaption("Hook\n\nFull story: https://x.test/a\nMore: https://x.test"), "Hook\n\nFull story: https://x.test/a\nLink in bio.\nMore: https://x.test");
  });
});

describe("retryUnlessAmbiguous", () => {
  const noWait = async () => {};
  const notSent = (message: string) => Object.assign(new Error(message), { ambiguous: false });
  it("tries again after a failure that cannot have posted", async () => {
    let calls = 0;
    const result = await retryUnlessAmbiguous(async () => {
      calls += 1;
      if (calls === 1) throw notSent("Request processing failed");
      return { id: "42" };
    }, { sleep: noWait });
    assert.deepEqual(result, { id: "42" });
    assert.equal(calls, 2);
  });
  it("does not try again when the post may have gone out", async () => {
    let calls = 0;
    const lost = Object.assign(new Error("publish returned no id"), { ambiguous: true });
    await assert.rejects(retryUnlessAmbiguous(async () => {
      calls += 1;
      throw lost;
    }, { sleep: noWait }), (error) => error === lost);
    assert.equal(calls, 1);
  });
  it("gives up after the last attempt and says how many it made", async () => {
    let calls = 0;
    await assert.rejects(retryUnlessAmbiguous(async () => {
      calls += 1;
      throw notSent("Request processing failed");
    }, { attempts: 3, sleep: noWait }), /Request processing failed \(after 3 attempts\)/);
    assert.equal(calls, 3);
  });
  it("reports each failed attempt before trying again", async () => {
    const seen: string[] = [];
    let calls = 0;
    await retryUnlessAmbiguous(async () => {
      calls += 1;
      if (calls < 3) throw notSent(`fail ${calls}`);
      return "ok";
    }, { attempts: 3, sleep: noWait, onRetry: (error: Error, attempt: number) => seen.push(`${attempt}:${error.message}`) });
    assert.deepEqual(seen, ["1:fail 1", "2:fail 2"]);
  });
});

describe("failedLines", () => {
  const failure = (ambiguous?: boolean) => Object.assign(new Error("Meta said\nno"), ambiguous === undefined ? {} : { ambiguous });
  it("says nothing was published only when Meta's error says so", () => {
    assert.equal(failedLines("facebook", failure(false)), "facebook FAILED Meta said no\nfacebook not-published\n");
  });
  it("warns, and claims nothing, when the post may have gone out", () => {
    assert.equal(failedLines("instagram", failure(true)), "instagram FAILED Meta said no (may have posted: check the account before retrying)\n");
  });
  it("treats an error of an unknown kind as one that may have posted", () => {
    assert.equal(failedLines("facebook", failure()), "facebook FAILED Meta said no (may have posted: check the account before retrying)\n");
  });
});

describe("the Meta script before it has sent anything", () => {
  // --dry and an empty home: there is no token, so this stops before any request.
  const run = async (...extra: string[]) => {
    const home = await mkdtemp(path.join(tmpdir(), "sd-meta-"));
    const file = path.join(home, "file.txt");
    await writeFile(file, "words");
    return promisify(execFile)(process.execPath, ["scripts/social-meta-reel.mjs", "post", file, file, "--dry", ...extra], { env: { ...process.env, HOME: home } }).then(
      () => assert.fail("expected a failure"),
      (error: { stdout: string; code: number }) => error,
    );
  };
  it("says nothing was published on the platform it was asked for", async () => {
    const { stdout, code } = await run("--only", "instagram");
    assert.deepEqual([code, stdout], [1, "instagram not-published\n"]);
  });
  it("says it for both when no platform was named", async () => {
    assert.equal((await run()).stdout, "facebook not-published\ninstagram not-published\n");
  });
});
