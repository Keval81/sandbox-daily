// Posts a finished reel to the Sandbox Daily Facebook Page and Instagram through Meta's own interface.
//   node scripts/social-meta-reel.mjs check
//   node scripts/social-meta-reel.mjs post <video.mp4> <caption.txt> [--cover cover.jpg] [--cover-ms 3500] [--only facebook|instagram] [--dry]
// Token: ~/.config/sandbox-daily/meta.token (a Meta system-user token that can act as the Sandbox Daily Page).
// Upload code is shared with the #Predict matchday pipeline.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { failedLines, instagramCaption, pickPage, retryUnlessAmbiguous } from "./social-meta-pick.mjs";

const GRAPH = "https://graph.facebook.com/v21.0";
const TOKEN_FILE = path.join(os.homedir(), ".config", "sandbox-daily", "meta.token");
const NEEDED = ["pages_manage_posts", "pages_read_engagement", "instagram_basic", "instagram_content_publish"];

let sending = false;

const fail = (message) => {
  const args = process.argv.slice(2);
  if (args[0] === "post" && !sending) {
    const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
    for (const name of only ? [only] : ["facebook", "instagram"]) process.stdout.write(`${name} not-published\n`);
  }
  process.stderr.write(`${message}\n`);
  process.exit(1);
};

async function get(route, token) {
  const response = await fetch(`${GRAPH}${route}`, { headers: { Authorization: `Bearer ${token}` } });
  const data = await response.json().catch(() => ({}));
  if (data.error || !response.ok) throw new Error(`Meta GET ${route.split("?")[0]} failed: ${data.error?.message ?? `HTTP ${response.status}`}`);
  return data;
}

async function loadMeta() {
  if (!fs.existsSync(TOKEN_FILE)) fail(`Meta token file not found at ${TOKEN_FILE}. Save the Sandbox Daily system-user token there.`);
  const token = fs.readFileSync(TOKEN_FILE, "utf8").trim();
  if (!token) fail(`Meta token file at ${TOKEN_FILE} is empty.`);
  const { data: pages = [] } = await get("/me/accounts?fields=id,name,instagram_business_account{id,username}&limit=100", token);
  const { data: assignedIg = [] } = await get("/me/assigned_instagram_accounts?fields=id,username", token);
  const ids = pickPage(pages, assignedIg);
  const { data: perms = [] } = await get("/me/permissions", token);
  const granted = perms.filter((entry) => entry.status === "granted").map((entry) => entry.permission);
  const missing = NEEDED.filter((name) => !granted.includes(name));
  if (missing.length) throw new Error(`The token is missing permissions: ${missing.join(", ")}.`);
  const { access_token: pageToken } = await get(`/${ids.pageId}?fields=access_token`, token);
  if (!pageToken) throw new Error(`Meta returned no Page token for ${ids.pageName}; the token cannot act as the Page.`);
  return { token, pageToken, ...ids };
}

// Facebook takes the reel's cover as an uploaded image; it can refuse while the video is still processing, so try a few times.
async function setFacebookCover({ meta, videoId, cover }) {
  let last;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const form = new FormData();
    form.append("source", new Blob([fs.readFileSync(cover)], { type: "image/jpeg" }), path.basename(cover));
    form.append("is_preferred", "true");
    const response = await fetch(`${GRAPH}/${videoId}/thumbnails`, { method: "POST", headers: { Authorization: `Bearer ${meta.pageToken}` }, body: form });
    const data = await response.json().catch(() => ({}));
    if (response.ok && !data.error) return data;
    last = data.error?.message ?? `HTTP ${response.status}`;
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error(`Facebook cover was not set: ${last}`);
}

const [command, ...rest] = process.argv.slice(2);
const flag = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);

try {
  if (command === "check") {
    const meta = await loadMeta();
    process.stdout.write(`Ready: Facebook Page "${meta.pageName}" and Instagram @${meta.igUsername}.\n`);
  } else if (command === "post") {
    const [file, captionFile] = rest;
    if (!file || !captionFile || !fs.existsSync(file) || !fs.existsSync(captionFile)) fail("usage: post <video.mp4> <caption.txt> [--cover cover.jpg] [--cover-ms 3500] [--only facebook|instagram] [--dry]");
    const caption = fs.readFileSync(captionFile, "utf8").trim();
    if (!caption) fail(`Caption file ${captionFile} is empty.`);
    const only = flag("--only");
    const publish = !rest.includes("--dry");
    const thumbOffsetMs = Number(flag("--cover-ms") ?? 3500);
    const cover = flag("--cover");
    if (cover && !fs.existsSync(cover)) fail(`Cover image not found: ${cover}`);
    const meta = await loadMeta();
    const shared = await import(pathToFileURL(path.join(os.homedir(), "Projects/predict-matchday-cards/clips/stories.mjs")).href);
    const jobs = [
      ["facebook", async () => {
        const posted = await shared.postFacebookReel({ meta, file, caption, publish });
        if (!publish || !cover) return posted;
        try {
          await setFacebookCover({ meta, videoId: posted.videoId, cover });
          return { ...posted, cover: "set" };
        } catch (error) {
          return { ...posted, cover: error.message };
        }
      }],
      ["instagram", () => retryUnlessAmbiguous(
        () => shared.postInstagramReel({ meta: { ...meta, pageToken: meta.token }, file, caption: instagramCaption(caption), thumbOffsetMs, publish }),
        { onRetry: (error, attempt) => process.stdout.write(`instagram attempt ${attempt} failed (${error.message}); trying again\n`) },
      )],
    ].filter(([name]) => !only || only === name);
    let failed = false;
    sending = true;
    for (const [name, run] of jobs) {
      try {
        process.stdout.write(`${name} ${publish ? "posted" : "uploaded, not published"} ${JSON.stringify(await run())}\n`);
      } catch (error) {
        failed = true;
        process.stdout.write(failedLines(name, error));
      }
    }
    if (failed) process.exit(1);
  } else {
    fail("usage: social-meta-reel check | post <video.mp4> <caption.txt> [--cover cover.jpg] [--cover-ms 3500] [--only facebook|instagram] [--dry]");
  }
} catch (error) {
  fail(error.message);
}
