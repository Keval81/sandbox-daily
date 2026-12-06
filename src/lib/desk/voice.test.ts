import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  MAX_AUDIO_BYTES,
  audioExtension,
  audioFileName,
  BUSY_MESSAGE,
  buildWhisperArgs,
  statusForVoiceError,
  transcribeUpload,
  type VoiceDeps,
} from "./voice";

const NOW = new Date("2026-12-06T11:32:41Z");
const EXPECTED_AUDIO = "story-20261206T113241Z.m4a";
const GB = 1024 * 1024 * 1024;

const setup = async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "desk-voice-"));
  const questions = path.join(root, "questions");
  await fs.mkdir(path.join(questions, "pending"), { recursive: true });
  await fs.writeFile(
    path.join(questions, "pending", "story.md.json"),
    JSON.stringify({
      doc: "story.md",
      headline: "A story",
      summary: "S",
      asked_at: "2026-12-06T09:00:00.000Z",
      deadline_at: "2026-12-06T15:00:00.000Z",
      questions: ["Why?"],
      assessment: null,
    })
  );
  return { questions };
};

const fakeDeps = (overrides: Partial<VoiceDeps> = {}): VoiceDeps => ({
  freeBytes: async () => GB,
  runWhisper: async (args) => {
    const outDir = args[args.indexOf("--output_dir") + 1];
    await fs.writeFile(path.join(outDir, "story-20261206T113241Z.txt"), "  Hello there.\n");
  },
  now: () => NOW,
  ...overrides,
});

const audioDirFiles = async (questions: string): Promise<string[]> =>
  fs.readdir(path.join(questions, "audio")).catch(() => []);

const AUDIO = new Uint8Array([1, 2, 3]);

test("audioExtension maps mime types and ignores codecs", () => {
  assert.equal(audioExtension("audio/mp4;codecs=mp4a.40.2"), "m4a");
  assert.equal(audioExtension("audio/x-m4a"), "m4a");
  assert.equal(audioExtension("audio/webm"), "webm");
  assert.throws(() => audioExtension("video/mp4"), /unsupported audio type: video\/mp4/);
});

test("audioFileName stamps the doc name with a UTC time", () => {
  assert.equal(audioFileName("story.md", NOW, "m4a"), EXPECTED_AUDIO);
});

test("buildWhisperArgs lists the whisper flags", () => {
  assert.deepEqual(buildWhisperArgs("/a.m4a", "/o", "small.en"), [
    "/a.m4a", "--model", "small.en", "--language", "en",
    "--output_format", "txt", "--output_dir", "/o", "--fp16", "False", "--verbose", "False",
  ]);
});

test("returns the transcript whisper wrote", async () => {
  const { questions } = await setup();
  const transcript = await transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, fakeDeps());
  assert.equal(transcript, "Hello there.");
});

test("keeps the audio when transcription fails", async () => {
  const { questions } = await setup();
  const deps = fakeDeps({ runWhisper: async () => { throw new Error("boom"); } });
  await assert.rejects(
    transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, deps),
    /Couldn't transcribe: boom/
  );
  const files = await audioDirFiles(questions);
  assert.ok(files.includes(EXPECTED_AUDIO));
  assert.ok(!files.includes(".transcribing"));
});

test("refuses a second note while one is transcribing", async () => {
  const { questions } = await setup();
  await fs.mkdir(path.join(questions, "audio"), { recursive: true });
  await fs.writeFile(path.join(questions, "audio", ".transcribing"), "");
  await assert.rejects(
    transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, fakeDeps()),
    { message: "Still transcribing your last note, try again in a couple of minutes" }
  );
  assert.deepEqual(await audioDirFiles(questions), [".transcribing"]);
});

test("replaces a lock left by a crashed run", async () => {
  const { questions } = await setup();
  const lock = path.join(questions, "audio", ".transcribing");
  await fs.mkdir(path.dirname(lock), { recursive: true });
  await fs.writeFile(lock, "");
  const old = new Date(NOW.getTime() - 11 * 60_000);
  await fs.utimes(lock, old, old);
  const transcript = await transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, fakeDeps({ now: () => NOW }));
  assert.equal(transcript, "Hello there.");
});

test("leaves no lock behind after a successful note", async () => {
  const { questions } = await setup();
  await transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, fakeDeps());
  assert.deepEqual((await audioDirFiles(questions)).sort(), [EXPECTED_AUDIO, "story-20261206T113241Z.txt"]);
});

test("does not delete a lock that another run took over", async () => {
  const { questions } = await setup();
  const lock = path.join(questions, "audio", ".transcribing");
  const deps = fakeDeps({
    runWhisper: async (args) => {
      await fs.writeFile(lock, "someone-else");
      const outDir = args[args.indexOf("--output_dir") + 1];
      await fs.writeFile(path.join(outDir, "story-20261206T113241Z.txt"), "Hi");
    },
  });
  await transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, deps);
  assert.equal(await fs.readFile(lock, "utf8"), "someone-else");
});

test("refuses before writing anything when the disk is nearly full", async () => {
  const { questions } = await setup();
  const deps = fakeDeps({ freeBytes: async () => 100 * 1024 * 1024 });
  await assert.rejects(
    transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, deps),
    { message: "Not enough disk space on the Mac to save your note" }
  );
  assert.deepEqual(await audioDirFiles(questions), []);
});

test("refuses audio over 25 MB", async () => {
  const { questions } = await setup();
  const big = new Uint8Array(MAX_AUDIO_BYTES + 1);
  await assert.rejects(
    transcribeUpload({ questions }, "story.md", "audio/mp4", big, fakeDeps()),
    /audio is too large/
  );
  assert.deepEqual(await audioDirFiles(questions), []);
});

test("refuses a doc with no pending set", async () => {
  const { questions } = await setup();
  await assert.rejects(
    transcribeUpload({ questions }, "other.md", "audio/mp4", AUDIO, fakeDeps()),
    /no questions waiting for other\.md/
  );
  assert.deepEqual(await audioDirFiles(questions), []);
});

test("keeps the transcript beside the audio", async () => {
  const { questions } = await setup();
  await transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, fakeDeps());
  const files = await audioDirFiles(questions);
  assert.ok(files.includes("story-20261206T113241Z.txt"));
});

test("keeps the transcript even when it is the only thing whisper wrote before failing", async () => {
  const { questions } = await setup();
  const deps = fakeDeps({
    runWhisper: async (args) => {
      const outDir = args[args.indexOf("--output_dir") + 1];
      await fs.writeFile(path.join(outDir, "story-20261206T113241Z.txt"), "partial");
      throw new Error("late crash");
    },
  });
  await assert.rejects(transcribeUpload({ questions }, "story.md", "audio/mp4", AUDIO, deps), /late crash/);
  assert.ok((await audioDirFiles(questions)).includes("story-20261206T113241Z.txt"));
});

test("busy errors map to 409", () => {
  assert.equal(statusForVoiceError(BUSY_MESSAGE), 409);
});
