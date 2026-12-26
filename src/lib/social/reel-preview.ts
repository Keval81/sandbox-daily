import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { ReelQueueEntry } from "./x-queue";

export interface ReelPreviewRequest {
  method: string;
  slug: string;
  version: string | null;
  part: string | null;
  range: string | null;
}

const SLUG = /^[a-z0-9-]{1,80}$/;
const COVER_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

const notFound = (): Response => new Response("Not found", { status: 404 });

async function readReadyReel(dir: string, slug: string, version: string | null): Promise<ReelQueueEntry | null> {
  try {
    const entry = JSON.parse(await readFile(path.join(dir, `${slug}.json`), "utf-8")) as ReelQueueEntry;
    const answerable = entry.status === "ready" || entry.status === "approved" || entry.status === "posting";
    const shown = answerable && Number.isInteger(entry.version) && String(entry.version) === version;
    return shown ? entry : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/** Resolves symlinks before comparing, so an entry cannot point the route at anything else on this Mac. */
async function fileInside(dir: string, file: string): Promise<{ path: string; size: number } | null> {
  try {
    const [root, real] = await Promise.all([realpath(dir), realpath(file)]);
    if (!real.startsWith(`${root}${path.sep}`)) return null;
    const info = await stat(real);
    return info.isFile() ? { path: real, size: info.size } : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

/** One `bytes=` range. Anything else is ignored, which HTTP allows: the whole file is sent. */
function parseRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const [, from, to] = match;
  if (from && to && Number(to) < Number(from)) return null;
  const start = from ? Number(from) : Math.max(size - Number(to), 0);
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start < size ? { start, end } : "unsatisfiable";
}

/** The video or cover of a reel waiting for, or given, Keval's answer, at exactly that version. */
export async function reelPreview(dir: string, request: ReelPreviewRequest): Promise<Response> {
  const { slug, version, part } = request;
  if (!SLUG.test(slug) || (part !== "video" && part !== "cover")) return notFound();

  const entry = await readReadyReel(dir, slug, version);
  if (!entry) return notFound();

  const wanted = part === "cover" ? entry.cover : entry.reelDir && path.join(entry.reelDir, "reel.mp4");
  if (!wanted) return notFound();

  const type = part === "video" ? "video/mp4" : COVER_TYPES[path.extname(wanted).toLowerCase()];
  const file = type ? await fileInside(dir, wanted) : null;
  if (!file) return notFound();

  const headers = new Headers({
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const range = parseRange(request.range, file.size);
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
  }

  if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${file.size}`);
  headers.set("Content-Length", String(range ? range.end - range.start + 1 : file.size));
  const status = range ? 206 : 200;
  // Next answers HEAD by running GET and never reads the body, so a stream opened here would never close.
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const bytes = range ?? { end: Math.max(file.size - 1, 0) };
  const body = Readable.toWeb(createReadStream(file.path, bytes)) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}
