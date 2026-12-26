// Uploads a finished reel to the Sandbox Daily YouTube channel as a Short, through YouTube's own interface.
//   node scripts/social-youtube.mjs auth      one-off: opens Google sign-in, stores a refresh token
//   node scripts/social-youtube.mjs check     shows which channel the stored sign-in reaches
//   node scripts/social-youtube.mjs upload <video.mp4> --title "..." --description <file.txt> [--cover cover.jpg] [--privacy private|unlisted|public]
// Files in ~/.config/sandbox-daily/: youtube-client.json (OAuth client downloaded from Google Cloud), youtube-token.json (written by auth).
// Until Google has audited the project, YouTube locks every upload to private whatever --privacy says.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { videoResource } from "./social-youtube-meta.mjs";

const DIR = path.join(os.homedir(), ".config", "sandbox-daily");
const CLIENT_FILE = path.join(DIR, "youtube-client.json");
const TOKEN_FILE = path.join(DIR, "youtube-token.json");
const SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];
const CHANNEL_HANDLE = "@sandboxdailytv";

let sending = false;

// The reel job reads this line: until the video bytes are sent, nothing can be on the channel.
const fail = (message) => {
  if (process.argv[2] === "upload" && !sending) process.stdout.write("youtube not-published\n");
  process.stderr.write(`${message}\n`);
  process.exit(1);
};

function client() {
  if (!fs.existsSync(CLIENT_FILE)) fail(`OAuth client file not found at ${CLIENT_FILE}. Download the Desktop client JSON from Google Cloud and save it there.`);
  const raw = JSON.parse(fs.readFileSync(CLIENT_FILE, "utf8"));
  const { client_id: id, client_secret: secret } = raw.installed ?? raw.web ?? {};
  if (!id || !secret) fail(`${CLIENT_FILE} is not an OAuth client file (no client_id / client_secret).`);
  return { id, secret };
}

async function tokenRequest(params) {
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams(params) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google sign-in failed: ${data.error_description ?? data.error ?? `HTTP ${response.status}`}`);
  return data;
}

async function accessToken() {
  if (!fs.existsSync(TOKEN_FILE)) fail(`Not signed in to YouTube yet. Run: node scripts/social-youtube.mjs auth`);
  const { refresh_token: refresh } = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
  const { id, secret } = client();
  const { access_token: token } = await tokenRequest({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" });
  return token;
}

async function api(token, url, options = {}) {
  const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.headers ?? {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`YouTube ${options.method ?? "GET"} ${new URL(url).pathname} failed: ${data.error?.message ?? `HTTP ${response.status}`}`);
  return { data, response };
}

async function myChannel(token) {
  const { data } = await api(token, "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true");
  const [channel] = data.items ?? [];
  if (!channel) throw new Error("This Google sign-in has no YouTube channel.");
  const handle = (channel.snippet.customUrl ?? "").toLowerCase();
  if (handle !== CHANNEL_HANDLE) throw new Error(`Signed in to the wrong channel: "${channel.snippet.title}" (${handle || "no handle"}), expected ${CHANNEL_HANDLE}. Run auth again and pick the Sandbox Daily channel.`);
  return { id: channel.id, title: channel.snippet.title, handle };
}

// Loopback sign-in: Google sends the browser back to a one-shot local server with the code.
function waitForCode({ id, state }) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.searchParams.get("state") !== state) {
        response.writeHead(400).end("State mismatch.");
        return;
      }
      response.end("Signed in. You can close this tab.");
      const redirect = `http://127.0.0.1:${server.address().port}`;
      server.close();
      const error = url.searchParams.get("error");
      if (error) reject(new Error(`Google sign-in was refused: ${error}`));
      else resolve({ code: url.searchParams.get("code"), redirect });
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const redirect = `http://127.0.0.1:${server.address().port}`;
      const query = new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state });
      const link = `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
      process.stdout.write(`Opening Google sign-in. Choose the Sandbox Daily channel.\nIf no browser opens, visit:\n${link}\n`);
      execFile("open", [link], () => {});
    });
  });
}

async function auth() {
  const { id, secret } = client();
  const { code, redirect } = await waitForCode({ id, state: crypto.randomBytes(16).toString("hex") });
  const tokens = await tokenRequest({ client_id: id, client_secret: secret, code, redirect_uri: redirect, grant_type: "authorization_code" });
  if (!tokens.refresh_token) throw new Error("Google returned no refresh token. Remove the app's access at myaccount.google.com/permissions and run auth again.");
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refresh_token: tokens.refresh_token }), { mode: 0o600 });
  fs.chmodSync(TOKEN_FILE, 0o600);
  const channel = await myChannel(tokens.access_token);
  process.stdout.write(`Signed in: YouTube channel "${channel.title}" (${channel.handle}).\n`);
}

const [command, ...rest] = process.argv.slice(2);
const flag = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);

try {
  if (command === "auth") {
    await auth();
  } else if (command === "check") {
    const channel = await myChannel(await accessToken());
    process.stdout.write(`Ready: YouTube channel "${channel.title}" (${channel.handle}).\n`);
  } else if (command === "upload") {
    const [file] = rest;
    const descriptionFile = flag("--description");
    const cover = flag("--cover");
    if (!file || !fs.existsSync(file) || !descriptionFile || !fs.existsSync(descriptionFile)) fail('usage: upload <video.mp4> --title "..." --description <file.txt> [--cover cover.jpg] [--privacy private|unlisted|public]');
    if (cover && !fs.existsSync(cover)) fail(`Cover image not found: ${cover}`);
    const body = videoResource({ title: flag("--title"), description: fs.readFileSync(descriptionFile, "utf8"), privacy: flag("--privacy") ?? "private" });
    const token = await accessToken();
    await myChannel(token);
    const bytes = fs.readFileSync(file);
    const { response: started } = await api(token, "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": String(bytes.length) },
      body: JSON.stringify(body),
    });
    sending = true;
    const { data: video } = await api(token, started.headers.get("location"), { method: "PUT", headers: { "Content-Type": "video/mp4" }, body: bytes });
    const result = { id: video.id, url: `https://youtube.com/shorts/${video.id}`, privacy: video.status?.privacyStatus };
    if (cover) {
      try {
        await api(token, `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${video.id}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: fs.readFileSync(cover) });
        result.cover = "set";
      } catch (error) {
        result.cover = error.message;
      }
    }
    process.stdout.write(`youtube uploaded ${JSON.stringify(result)}\n`);
    if (result.privacy !== body.status.privacyStatus) process.stdout.write(`Note: asked for ${body.status.privacyStatus}, YouTube set ${result.privacy} (expected until the project passes Google's audit).\n`);
  } else {
    fail("usage: social-youtube auth | check | upload <video.mp4> --title ... --description <file> [--cover jpg] [--privacy ...]");
  }
} catch (error) {
  fail(error.message);
}
