// Publishing a reel to Facebook and Instagram. The requests were copied from the #Predict pipeline
// (predict-matchday-cards/clips/stories.mjs) so that the rule below is versioned and tested here.
//
// The rule: an error carries `ambiguous === false` only when nothing can have been made public. Every error from
// the request that publishes is ambiguous, whatever Meta answers, unless the connection was never opened.
import fs from "node:fs";
import path from "node:path";

/**
 * @typedef {{ pageId: string, igUserId: string, token: string, pageToken: string }} Meta
 * @typedef {(url: string, init: RequestInit) => Promise<Response>} Fetch
 * @typedef {(ms: number) => Promise<unknown>} Sleep
 */

const GRAPH = "https://graph.facebook.com/v21.0";
const IG_UPLOAD = "https://rupload.facebook.com/ig-api-upload/v21.0";
const TIMEOUT_MS = 120_000;
const COVER_TIMEOUT_MS = 60_000;
const COVER_ATTEMPTS = 6;
const COVER_WAIT_MS = 10_000;
const POLL_INTERVAL_MS = 3000;
const POLL_LIMIT_MS = 120_000;
// Only failures that happen before a connection exists. Unreachable-network codes can also arrive mid-request, so they count as unknown.
const NEVER_SENT = new Set(["ENOTFOUND", "ECONNREFUSED", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

const sleepFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const redact = (text, tokens) => tokens.filter(Boolean).reduce((out, t) => out.split(t).join("[redacted]"), String(text));

export class MetaError extends Error {
  constructor(message, ambiguous) {
    super(message);
    this.name = "MetaError";
    this.ambiguous = ambiguous;
  }
}

async function request({ fetch, url, method = "GET", token, headers = {}, body, publishing = false, secrets = [] }) {
  const label = `${method} ${url.split("?")[0].replace(/^https:\/\/[^/]+/, "")}`;
  let response;
  try {
    response = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...headers }, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new MetaError(`Meta request failed (${label}): ${redact(error.message, [token, ...secrets])}`, publishing && !NEVER_SENT.has(error.cause?.code));
  }
  const data = await response.json().catch(() => ({}));
  if (data?.error || !response.ok) {
    const { message = `HTTP ${response.status}`, code } = data?.error ?? {};
    throw new MetaError(redact(`Meta ${label} failed: ${message} (code ${code ?? response.status})`, [token, ...secrets]), publishing);
  }
  return data;
}

const json = (value) => ({ headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });

const uploadBytes = ({ fetch, url, token, file, secrets }) => {
  const bytes = fs.readFileSync(file);
  return request({
    fetch,
    url,
    method: "POST",
    token,
    secrets,
    headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(bytes.length), "Content-Type": "application/octet-stream" },
    body: bytes,
  });
};

/**
 * @param {{ meta: Meta, file: string, caption: string, thumbOffsetMs?: number, publish?: boolean }} reel
 * @param {{ fetch?: Fetch, sleep?: Sleep }} [deps]
 */
export async function postInstagramReel({ meta, file, caption, thumbOffsetMs, publish = true }, { fetch = globalThis.fetch, sleep = sleepFor } = {}) {
  const token = meta.pageToken;
  const secrets = [meta.token];
  const container = { media_type: "REELS", upload_type: "resumable", caption, share_to_feed: true, ...(Number.isFinite(thumbOffsetMs) ? { thumb_offset: Math.round(thumbOffsetMs) } : {}) };
  const created = await request({ fetch, url: `${GRAPH}/${meta.igUserId}/media`, method: "POST", token, secrets, ...json(container) });
  if (!created.id) throw new MetaError("Instagram reel container was not created: Meta returned no id.", false);
  const containerId = created.id;
  await uploadBytes({ fetch, url: created.uri ?? `${IG_UPLOAD}/${containerId}`, token, file, secrets });
  for (let waited = 0; ; waited += POLL_INTERVAL_MS) {
    const { status_code: status, status: detail } = await request({ fetch, url: `${GRAPH}/${containerId}?fields=status_code,status`, token, secrets });
    if (status === "FINISHED") break;
    if (status === "ERROR" || status === "EXPIRED") throw new MetaError(`Instagram reel container ${containerId} ended in ${status}${detail ? `: ${detail}` : ""}.`, false);
    if (waited + POLL_INTERVAL_MS > POLL_LIMIT_MS) throw new MetaError(`Instagram reel container ${containerId} was still ${status} after ${POLL_LIMIT_MS / 1000}s.`, false);
    await sleep(POLL_INTERVAL_MS);
  }
  if (!publish) return { containerId };
  const published = await request({ fetch, url: `${GRAPH}/${meta.igUserId}/media_publish`, method: "POST", token, secrets, publishing: true, ...json({ creation_id: containerId }) });
  if (!published.id) throw new MetaError("Instagram reel publish returned no id; it may or may not have posted.", true);
  return { id: published.id, containerId };
}

/**
 * @param {{ meta: Meta, file: string, caption: string, publish?: boolean }} reel
 * @param {{ fetch?: Fetch }} [deps]
 */
export async function postFacebookReel({ meta, file, caption, publish = true }, { fetch = globalThis.fetch } = {}) {
  const token = meta.pageToken;
  const secrets = [meta.token];
  const route = `${GRAPH}/${meta.pageId}/video_reels`;
  const started = await request({ fetch, url: route, method: "POST", token, secrets, ...json({ upload_phase: "start" }) });
  if (!started.video_id || !started.upload_url) throw new MetaError("Facebook reel upload did not start: Meta returned no video id or upload address.", false);
  await uploadBytes({ fetch, url: started.upload_url, token, file, secrets });
  if (!publish) return { videoId: started.video_id };
  const finished = await request({
    fetch,
    url: route,
    method: "POST",
    token,
    secrets,
    publishing: true,
    ...json({ upload_phase: "finish", video_id: started.video_id, video_state: "PUBLISHED", description: caption ?? "" }),
  });
  if (!finished.success) throw new MetaError("Facebook reel finish did not report success; it may or may not have posted.", true);
  return { id: started.video_id, videoId: started.video_id };
}

// Facebook takes the reel's cover as an uploaded image; it can refuse while the video is still processing, so try a few times.
async function setFacebookCover({ meta, videoId, cover }, { fetch, sleep }) {
  let last;
  for (let attempt = 0; attempt < COVER_ATTEMPTS; attempt += 1) {
    if (attempt > 0) await sleep(COVER_WAIT_MS);
    try {
      const form = new FormData();
      form.append("source", new Blob([fs.readFileSync(cover)], { type: "image/jpeg" }), path.basename(cover));
      form.append("is_preferred", "true");
      const response = await fetch(`${GRAPH}/${videoId}/thumbnails`, { method: "POST", headers: { Authorization: `Bearer ${meta.pageToken}` }, body: form, signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
      const data = await response.json().catch(() => ({}));
      if (response.ok && !data.error) return;
      last = data.error?.message ?? `HTTP ${response.status}`;
    } catch (error) {
      last = error.message;
    }
  }
  throw new Error(`Facebook cover was not set: ${redact(last, [meta.token, meta.pageToken]).replace(/\s*\n\s*/g, " ")}`);
}

/** The success line is written the moment Meta accepts the publish, so nothing afterwards can lose the id. */
/**
 * @param {{ meta: Meta, file: string, caption: string, cover?: string, publish?: boolean }} reel
 * @param {{ fetch?: Fetch, sleep?: Sleep, write?: (line: string) => unknown }} [deps]
 */
export async function publishFacebook({ meta, file, caption, cover, publish = true }, { fetch = globalThis.fetch, sleep = sleepFor, write = (line) => process.stdout.write(line) } = {}) {
  const posted = await postFacebookReel({ meta, file, caption, publish }, { fetch });
  write(`facebook ${publish ? "posted" : "uploaded, not published"} ${JSON.stringify(posted)}\n`);
  if (!publish || !cover) return;
  try {
    await setFacebookCover({ meta, videoId: posted.videoId, cover }, { fetch, sleep });
    write("facebook cover set\n");
  } catch (error) {
    write(`facebook cover-failed ${error.message}\n`);
  }
}
