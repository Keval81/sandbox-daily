// The upload itself, apart from sign-in, so that what it prints and when can be tested.
import fs from "node:fs";

const COVER_TIMEOUT_MS = 60_000;

async function api(fetch, token, url, options = {}) {
  const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers ?? {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`YouTube ${options.method ?? "GET"} ${new URL(url).pathname} failed: ${data.error?.message ?? `HTTP ${response.status}`}`);
  return { data, response };
}

/**
 * `youtube not-published` is written only for a failure before the video bytes are sent; after that the video may
 * exist, whatever YouTube answers. The success line comes before the cover, so a slow cover cannot lose the id.

 *
 * @param {{ token: string, file: string, body: object, cover?: string }} short
 * @param {{ fetch?: (url: string, init: RequestInit) => Promise<Response>, write?: (line: string) => unknown }} [deps]
 */
export async function uploadShort({ token, file, body, cover }, { fetch = globalThis.fetch, write = (line) => process.stdout.write(line) } = {}) {
  let bytes;
  let session;
  try {
    bytes = fs.readFileSync(file);
    const { response } = await api(fetch, token, "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(bytes.length) },
      body: JSON.stringify(body),
    });
    session = response.headers.get("location");
    if (!session) throw new Error("YouTube gave no upload address.");
  } catch (error) {
    write("youtube not-published\n");
    throw error;
  }
  const { data: video } = await api(fetch, token, session, { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: bytes });
  if (!video.id) throw new Error("YouTube returned no video id; the video may or may not be on the channel.");
  const result = { id: video.id, url: `https://youtube.com/shorts/${video.id}`, privacy: video.status?.privacyStatus };
  write(`youtube uploaded ${JSON.stringify(result)}\n`);
  if (cover) {
    try {
      await api(fetch, token, `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${video.id}`, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: fs.readFileSync(cover),
        signal: AbortSignal.timeout(COVER_TIMEOUT_MS),
      });
      write("youtube cover set\n");
    } catch (error) {
      write(`youtube cover-failed ${error.message.replace(/\s*\n\s*/g, " ")}\n`);
    }
  }
  return result;
}
