import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { uploadShort } from "./social-youtube-upload.mjs";

type Reply = { status?: number; body?: unknown; throws?: Error; location?: string };
const ok: Record<string, Reply> = {
  start: { location: "https://upload.test/session" },
  bytes: { body: { id: "y1", status: { privacyStatus: "public" } } },
  cover: { body: {} },
};

async function upload(replies: Partial<typeof ok> = {}) {
  const file = path.join(await mkdtemp(path.join(tmpdir(), "sd-yt-")), "reel.mp4");
  await writeFile(file, "video");
  const lines: string[] = [];
  let linesBeforeCover = -1;
  const fetch = async (url: string) => {
    const route = url.includes("uploadType=resumable") ? "start" : url.includes("thumbnails") ? "cover" : "bytes";
    if (route === "cover") linesBeforeCover = lines.length;
    const reply = { ...ok, ...replies }[route]!;
    if (reply.throws) throw reply.throws;
    return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200, headers: reply.location ? { location: reply.location } : {} });
  };
  const run = uploadShort({ token: "t", file, body: { snippet: {}, status: {} }, cover: file }, { fetch, write: (line: string) => lines.push(line) });
  const error = await run.then(() => null, (e: Error) => e);
  return { lines, linesBeforeCover, error };
}

describe("uploading a Short", () => {
  it("writes the success line before the cover, then says the cover was set", async () => {
    const { lines, linesBeforeCover } = await upload();
    assert.equal(linesBeforeCover, 1);
    assert.deepEqual(lines, ['youtube uploaded {"id":"y1","url":"https://youtube.com/shorts/y1","privacy":"public"}\n', "youtube cover set\n"]);
  });

  it("keeps the id when the cover fails", async () => {
    const { lines, error } = await upload({ cover: { status: 403, body: { error: { message: "no thumbnails" } } } });
    assert.equal(error, null);
    assert.match(lines[0]!, /^youtube uploaded /);
    assert.match(lines[1]!, /^youtube cover-failed .*no thumbnails\n$/);
  });

  it("says nothing was published when it fails before the video bytes are sent", async () => {
    for (const start of [{ status: 400, body: { error: { message: "quota" } } }, {}]) {
      const { lines, error } = await upload({ start });
      assert.deepEqual(lines, ["youtube not-published\n"]);
      assert.ok(error);
    }
  });

  for (const [what, bytes] of [
    ["YouTube refuses them", { status: 400, body: { error: { message: "no" } } }],
    ["the connection drops", { throws: new TypeError("socket hang up") }],
    ["no id comes back", { body: {} }],
  ] as const) {
    it(`claims nothing once the bytes are sent and ${what}`, async () => {
      const { lines, error } = await upload({ bytes });
      assert.deepEqual(lines, []);
      assert.ok(error);
    });
  }
});
