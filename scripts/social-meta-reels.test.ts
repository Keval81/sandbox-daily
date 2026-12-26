import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { retryUnlessAmbiguous } from "./social-meta-pick.mjs";
import { postFacebookReel, postInstagramReel, publishFacebook } from "./social-meta-reels.mjs";

const meta = { pageId: "p1", igUserId: "ig1", token: "system-token", pageToken: "page-token" };
const noWait = async () => {};

type Reply = { status?: number; body?: unknown; throws?: Error };
const refusedUpload: Reply = { status: 400, body: { error: { message: "Request processing failed", code: 6000 } } };

/** Answers by what is asked for. A list is used in order, and its last answer repeats. */
function meta_(replies: Record<string, Reply | Reply[]>) {
  const asked: string[] = [];
  const counts: Record<string, number> = {};
  const fetch = async (url: string, init: { method?: string; body?: unknown }) => {
    const route = url.includes("rupload") || url.includes("upload.test") ? "upload"
      : url.includes("media_publish") ? "publish"
      : url.includes("/thumbnails") ? "thumbnail"
      : url.endsWith("/media") ? "container"
      : url.includes("status_code") ? "status"
      : String(init.body).includes('"finish"') ? "finish" : "start";
    asked.push(route);
    const list = [replies[route] ?? []].flat();
    const reply = list[Math.min(counts[route] ?? 0, list.length - 1)]!;
    counts[route] = (counts[route] ?? 0) + 1;
    if (reply.throws) throw reply.throws;
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200 });
  };
  return { fetch, asked, times: (route: string) => asked.filter((r) => r === route).length };
}

const instagramOk = {
  container: { body: { id: "c1", uri: "https://upload.test/c1" } },
  upload: { body: {} },
  status: { body: { status_code: "FINISHED" } },
  publish: { body: { id: "ig-post" } },
};
const facebookOk = {
  start: { body: { video_id: "v1", upload_url: "https://upload.test/v1" } },
  upload: { body: {} },
  finish: { body: { success: true } },
};

async function video(): Promise<string> {
  const file = path.join(await mkdtemp(path.join(tmpdir(), "sd-meta-reels-")), "reel.mp4");
  await writeFile(file, "video");
  return file;
}

const instagram = async (fake: ReturnType<typeof meta_>) => {
  const file = await video();
  return retryUnlessAmbiguous(() => postInstagramReel({ meta, file, caption: "words" }, { fetch: fake.fetch, sleep: noWait }), { sleep: noWait });
};

describe("an error from the request that publishes", () => {
  const unlisted: [string, Reply][] = [
    ["a refusal with a code nobody listed", { status: 400, body: { error: { message: "Something odd", code: 9007 } } }],
    ["a reply with no error code", { status: 403, body: {} }],
    ["a lost connection", { throws: new TypeError("socket hang up") }],
    ["a reply with no id", { body: {} }],
  ];
  for (const [what, reply] of unlisted) {
    it(`is ambiguous and never tried again on Instagram: ${what}`, async () => {
      const fake = meta_({ ...instagramOk, publish: reply });
      await assert.rejects(instagram(fake), (error: Error & { ambiguous?: boolean }) => error.ambiguous === true);
      assert.deepEqual([fake.times("publish"), fake.times("container")], [1, 1]);
    });

    it(`is ambiguous on Facebook: ${what}`, async () => {
      const fake = meta_({ ...facebookOk, finish: reply });
      await assert.rejects(postFacebookReel({ meta, file: await video(), caption: "words" }, { fetch: fake.fetch }), (error: Error & { ambiguous?: boolean }) => error.ambiguous === true);
    });
  }

  it("is not ambiguous when the connection was never opened", async () => {
    const closed = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    const fake = meta_({ ...instagramOk, publish: [{ throws: closed }, { body: { id: "ig-post" } }] });
    assert.equal((await instagram(fake)).id, "ig-post");
  });
});

describe("an error before anything is public", () => {
  it("is tried again: the upload refused with a 400 twice, then published once", async () => {
    const fake = meta_({ ...instagramOk, upload: [refusedUpload, refusedUpload, { body: {} }] });
    assert.equal((await instagram(fake)).id, "ig-post");
    assert.deepEqual([fake.times("upload"), fake.times("publish")], [3, 1]);
  });

  it("is stated as certainly not published when it keeps failing", async () => {
    const fake = meta_({ ...instagramOk, status: { body: { status_code: "ERROR" } } });
    await assert.rejects(instagram(fake), (error: Error & { ambiguous?: boolean }) => error.ambiguous === false);
    assert.equal(fake.times("publish"), 0);
  });
});

describe("an error that does not say whether anything went out", () => {
  it("is not tried again", async () => {
    let calls = 0;
    await assert.rejects(retryUnlessAmbiguous(async () => {
      calls += 1;
      throw new TypeError("x is undefined");
    }, { sleep: noWait }));
    assert.equal(calls, 1);
  });
});

describe("the Facebook success line", () => {
  const publish = async (thumbnail: Reply) => {
    const file = await video();
    const lines: string[] = [];
    const fake = meta_({ ...facebookOk, thumbnail });
    let linesBeforeCover = -1;
    const fetch = async (url: string, init: { method?: string; body?: unknown }) => {
      if (url.includes("/thumbnails") && linesBeforeCover < 0) linesBeforeCover = lines.length;
      return fake.fetch(url, init);
    };
    await publishFacebook({ meta, file, caption: "words", cover: file }, { fetch, sleep: noWait, write: (line: string) => lines.push(line) });
    return { lines, linesBeforeCover };
  };

  it("is written before any cover work, with the id", async () => {
    const { lines, linesBeforeCover } = await publish({ body: { success: true } });
    assert.equal(linesBeforeCover, 1);
    assert.deepEqual(lines, ['facebook posted {"id":"v1","videoId":"v1"}\n', "facebook cover set\n"]);
  });

  it("stands when the cover fails, which is said on a second line", async () => {
    const { lines } = await publish({ status: 400, body: { error: { message: "still\nprocessing" } } });
    assert.equal(lines[0], 'facebook posted {"id":"v1","videoId":"v1"}\n');
    assert.equal(lines[1], "facebook cover-failed Facebook cover was not set: still processing\n");
  });
});
