import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { deskRoots } from "@/lib/desk/paths";
import { statusForQuestionError } from "@/lib/desk/questions-request";
import {
  WHISPER_TIMEOUT_REASON,
  statusForVoiceError,
  transcribeUpload,
  type VoiceDeps,
} from "@/lib/desk/voice";

const DEFAULT_WHISPER_BIN = "/Users/sandboxsansan/Library/Python/3.9/bin/whisper";

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const realDeps: VoiceDeps = {
  freeBytes: async (dir) => {
    const stats = await statfs(dir);
    return stats.bavail * stats.bsize;
  },
  runWhisper: (args, timeoutMs) =>
    new Promise<void>((resolve, reject) => {
      execFile(
        process.env.WHISPER_BIN ?? DEFAULT_WHISPER_BIN,
        args,
        { timeout: timeoutMs, env: { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH ?? ""}` } },
        (error, _stdout, stderr) => {
          if (error === null) return resolve();
          if (error.killed) return reject(new Error(WHISPER_TIMEOUT_REASON));
          const detail = stderr.trim().split("\n").pop() ?? "";
          reject(new Error(detail === "" ? error.message : detail));
        }
      );
    }),
  now: () => new Date(),
};

export async function POST(request: Request): Promise<Response> {
  if (!operatorSurfaceEnabled()) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch (error) {
    return Response.json({ error: `could not read the upload: ${messageOf(error)}` }, { status: 400 });
  }
  const doc = form.get("doc");
  const audio = form.get("audio");
  if (typeof doc !== "string" || doc.trim() === "") {
    return Response.json({ error: "expected doc to be a non-empty string" }, { status: 400 });
  }
  if (!(audio instanceof File)) {
    return Response.json({ error: "expected audio to be an uploaded file" }, { status: 400 });
  }

  try {
    const bytes = new Uint8Array(await audio.arrayBuffer());
    const transcript = await transcribeUpload(deskRoots(), doc, audio.type, bytes, realDeps);
    return Response.json({ ok: true, transcript });
  } catch (error) {
    const message = messageOf(error);
    const status = statusForVoiceError(message) ?? statusForQuestionError(message);
    return Response.json({ error: message }, { status });
  }
}
