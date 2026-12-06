import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertDocName, getPendingQuestions } from "./questions";

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MIN_FREE_BYTES = 500 * 1024 * 1024;
export const WHISPER_TIMEOUT_MS = 6 * 60_000;
export const WHISPER_TIMEOUT_REASON = "took longer than 6 minutes";

const STALE_LOCK_MS = 10 * 60_000;

export const DISK_FULL_MESSAGE = "Not enough disk space on the Mac to save your note";
export const BUSY_MESSAGE = "Still transcribing your last note";

export interface VoiceDeps {
  freeBytes(dir: string): Promise<number>;
  runWhisper(args: string[], timeoutMs: number): Promise<void>;
  now(): Date;
}

type AudioExtension = "m4a" | "webm" | "ogg" | "wav";

const EXTENSIONS: Record<string, AudioExtension> = {
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
};

export const audioExtension = (mime: string): AudioExtension => {
  const extension = EXTENSIONS[mime.split(";")[0].trim().toLowerCase()];
  if (extension === undefined) throw new Error(`unsupported audio type: ${mime}`);
  return extension;
};

const pad = (n: number): string => String(n).padStart(2, "0");

export const audioFileName = (doc: string, now: Date, ext: string): string => {
  const stamp =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  return `${doc.replace(/\.md$/, "")}-${stamp}.${ext}`;
};

export const buildWhisperArgs = (audioPath: string, outDir: string, model: string): string[] => [
  audioPath, "--model", model, "--language", "en",
  "--output_format", "txt", "--output_dir", outDir, "--fp16", "False",
];

export const statusForVoiceError = (message: string): 400 | 409 | 507 | null => {
  if (message === BUSY_MESSAGE) return 409;
  if (message === DISK_FULL_MESSAGE) return 507;
  if (message.startsWith("unsupported audio type") || message.startsWith("audio is too large")) return 400;
  return null;
};

const isCode = (error: unknown, code: string): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === code;

const acquireLock = async (lock: string, now: Date): Promise<void> => {
  await fs.mkdir(path.dirname(lock), { recursive: true });
  try {
    await fs.writeFile(lock, "", { flag: "wx" });
    return;
  } catch (error) {
    if (!isCode(error, "EEXIST")) throw error;
  }
  const stat = await fs.stat(lock).catch(() => null);
  if (stat !== null && now.getTime() - stat.mtimeMs < STALE_LOCK_MS) throw new Error(BUSY_MESSAGE);
  await fs.rm(lock, { force: true });
  try {
    await fs.writeFile(lock, "", { flag: "wx" });
  } catch (error) {
    if (isCode(error, "EEXIST")) throw new Error(BUSY_MESSAGE);
    throw error;
  }
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function transcribeUpload(
  roots: { questions: string },
  doc: string,
  mime: string,
  audio: Uint8Array,
  deps: VoiceDeps
): Promise<string> {
  assertDocName(doc);
  await getPendingQuestions(roots.questions, doc);
  const ext = audioExtension(mime);
  if (audio.byteLength > MAX_AUDIO_BYTES) {
    throw new Error(`audio is too large: expected at most ${MAX_AUDIO_BYTES} bytes, received ${audio.byteLength}`);
  }
  if ((await deps.freeBytes(roots.questions)) < MIN_FREE_BYTES) throw new Error(DISK_FULL_MESSAGE);

  const audioDir = path.join(roots.questions, "audio");
  const lock = path.join(audioDir, ".transcribing");
  await acquireLock(lock, deps.now());
  let outDir: string | null = null;
  try {
    const name = audioFileName(doc, deps.now(), ext);
    const audioPath = path.join(audioDir, name);
    await fs.writeFile(audioPath, audio);
    outDir = await fs.mkdtemp(path.join(os.tmpdir(), "desk-whisper-"));
    const model = process.env.WHISPER_MODEL ?? "base.en";
    try {
      await deps.runWhisper(buildWhisperArgs(audioPath, outDir, model), WHISPER_TIMEOUT_MS);
      const text = await fs.readFile(path.join(outDir, `${path.basename(name, `.${ext}`)}.txt`), "utf8");
      return text.trim();
    } catch (error) {
      throw new Error(`Couldn't transcribe: ${reasonOf(error)}. Your recording is saved, try again.`);
    }
  } finally {
    if (outDir !== null) await fs.rm(outDir, { recursive: true, force: true });
    await fs.rm(lock, { force: true });
  }
}
