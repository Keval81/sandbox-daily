# Voice Take Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** SanSan records one voice note per promoted story on the desk; the Mac transcribes it with local Whisper; the edited transcript becomes the article's position.

**Architecture:** The question agent asks ≤3 opinion prompts. The desk card records with `MediaRecorder`, uploads to a new operator-only route that saves the audio and runs the whisper CLI synchronously, then sends the edited transcript through a new `take` action that writes the existing position sidecar with `text` set. The writer needs no change (`renderPosition` already prefers `text`).

**Tech Stack:** Next.js 16 app routes (read `node_modules/next/dist/docs/` before writing route code — AGENTS.md), React client component, node:test + tsx, openai-whisper CLI, ffmpeg.

**Spec:** `docs/superpowers/specs/2026-12-06-voice-take-design.md`

## Global Constraints

- TDD; TS strict; no `any`; named exports; `const`; async/await; no `console.log` in production code.
- No new npm dependency. `MediaRecorder`, `FormData`, `fs.statfs` are built in.
- Don't restart or stop the :3000 operator server; don't edit `next.config.ts`.
- Work in worktrees, not the live checkouts: `sandbox-daily` on branch `feat/voice-take`, `ssnn-outputs` on branch `feat/voice-take-questions`. **The disk is full** (136 MB free on 2026-12-06): get space cleared before starting, and symlink `node_modules` from the live checkout into each worktree rather than reinstalling.
- Stage explicit paths only. No merge into the live checkouts and no push without SanSan's word.
- Values pinned by the spec: recording cap **5:00**; Record disabled under **10 minutes** left; audio max **25 MB**; whisper timeout **4 minutes**; free-space floor **500 MB**; `WHISPER_BIN` default `/Users/sandboxsansan/Library/Python/3.9/bin/whisper`; `WHISPER_MODEL` default `small.en`; `MAX_QUESTIONS` **3**; operator `by` = `"sansan"`.

## Review Focus

1. Send arrives after the timeout claimed the set: the transcript stays on screen with "Too late: this story was written without your view"; nothing is lost silently (Task 4 test on `takeErrorMessage`).
2. Whisper fails or times out: the audio file is still on disk and the route answers a readable error (Task 3 test "keeps the audio when transcription fails").
3. Two uploads at once: the second gets 409 "Still transcribing your last note" (Task 3 lock test).
4. Disk nearly full: the upload is refused before any write (Task 3 free-space test).
5. A blank or whitespace transcript sent as a take: error, not a silent skip (Task 2 test).

---

### Task 1: Opinion prompts in the question agent (ssnn-outputs)

**Files:**
- Modify: `question-agent/src/config.ts:6` (`MAX_QUESTIONS = 3`)
- Modify: `question-agent/src/prompts.ts` (`QUESTION_SYSTEM_PROMPT`)
- Modify: `question-agent/src/generate.ts:141` (push copy)
- Test: `question-agent/tests/prompts.test.ts`, `question-agent/tests/generate.test.ts`

**Interfaces:** Produces nothing that other tasks import.

- [ ] **Step 1: Write failing tests**
  - `prompts.test.ts`: `it("asks for at most three questions")` asserts the prompt contains `"between 1 and 3"`. `it("bans questions about how to write the piece")` asserts it contains `"what to lead with"` and `"how hard to press"` inside a sentence starting `"Never ask"`. `it("frames the questions as prompts for a spoken take")` asserts it contains `"spoken take"`.
  - `generate.test.ts`: update the existing notify assertion to expect title `"Record your take"` and body `` `Record your take on: ${headline}` ``.
- [ ] **Step 2: Run** `npm test` in `question-agent`. Expected: the new assertions FAIL.
- [ ] **Step 3: Implement.** Set `MAX_QUESTIONS = 3`. In the prompt, replace the line "Each question draws out the editor's position…" with: each question asks what he thinks (his stance, who is right or wrong, what matters, what should happen next), answerable in a sentence or two of a spoken take. Add a rule: `Never ask how to write or structure the piece: what to lead with, how much weight to give an angle, how hard to press a point, or whether something deserves its own section.` Keep all other rules. Change the push copy.
- [ ] **Step 4: Run** `npm test` and `npx tsc --noEmit -p .` in `question-agent`. Expected: all pass, 0 errors.
- [ ] **Step 5: Commit**
```bash
git add question-agent/src/config.ts question-agent/src/prompts.ts question-agent/src/generate.ts question-agent/tests/prompts.test.ts question-agent/tests/generate.test.ts
git commit -m "feat(questions): three opinion prompts for a spoken take"
```

### Task 2: `take` action — transcript becomes the position (sandbox-daily)

**Files:**
- Modify: `src/lib/desk/questions.ts` (add `sendTake`)
- Modify: `src/lib/desk/questions-request.ts` (`take` variant; error prefixes)
- Modify: `src/app/admin/desk/questions/route.ts` (dispatch `take`)
- Test: `src/lib/desk/questions.test.ts`, `src/lib/desk/questions-request.test.ts`

**Interfaces:**
- Produces: `sendTake(roots: QuestionRoots, doc: string, text: string, rawBy: string, now: Date): Promise<void>`. `QuestionsRequest` gains `{ doc: string; action: "take"; text: string }`. Route body `{doc, action: "take", text}`, which answers `{ok: true, doc}` or `{error}` with the status from `statusForQuestionError`.

- [ ] **Step 1: Write failing tests** (use the fixture helpers already in `questions.test.ts`)
  - `it("writes the transcript as the position text and resolves the set as answered")`: the sidecar equals `{by: "sansan", origin: "questions", recorded_at: now.toISOString(), text: "My take.", answers: null}`; `done/<doc>.json` has `resolution: "answered"`; `pending/<doc>.json` is gone.
  - `it("trims the take before saving")`: text `"  My take.  "` is saved as `"My take."`.
  - `it("refuses a blank take instead of skipping")`: `"   "` rejects with a message starting `"take for "` and ending `"is empty"`, and the set stays pending.
  - `it("refuses a take from an agent")`: by `"agent:writer"` rejects with `/answers must be the editor's own words/`.
  - `it("reports a take that arrives after the timeout")`: with the set already in `done/`, it rejects with a message starting `"already written without your view"`.
  - `questions-request.test.ts`: `parseQuestionsRequest({doc: "a.md", action: "take", text: "x"})` deep-equals `{doc: "a.md", action: "take", text: "x"}`; a non-string `text` gives `{error: /expected text to be a string/}`; the error for an unknown action lists `"answer", "skip" or "take"`. `statusForQuestionError("take for a.md is empty")` is 400.
- [ ] **Step 2: Run** `npm run test:lib`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `sendTake` next to `answerQuestions`, reusing `loadPending`, `resolve` and `writeJsonAtomic` exactly as `answerQuestions` does (same rollback). Blank-text error: `` `take for ${doc} is empty` ``. Add `"take for "` to `CALLER_MISTAKES`. Add the `take` branch to the route; `by` stays `OPERATOR`.
- [ ] **Step 4: Run** `npm run test:lib` and `npx tsc --noEmit`. Expected: pass, 0 errors.
- [ ] **Step 5: Commit** the five files: `feat(desk): send a free-text take as the story's position`.

### Task 3: Voice upload and local transcription (sandbox-daily + one ssnn-outputs line)

**Files:**
- Create: `src/lib/desk/voice.ts`
- Create: `src/app/admin/desk/questions/voice/route.ts`
- Test: `src/lib/desk/voice.test.ts`
- Modify (ssnn-outputs worktree): `.gitignore` (add `questions/audio/`)

**Interfaces:**
- Produces (all exported from `voice.ts`):
  - `audioExtension(mime: string): "m4a" | "webm" | "ogg" | "wav"`: `audio/mp4` and `audio/x-m4a` give `m4a`; `audio/webm` gives `webm`, and so on. Throws `` `unsupported audio type: ${mime}` `` otherwise. Ignore `;codecs=…`.
  - `audioFileName(doc: string, now: Date, ext: string): string`: `"<doc without .md>-<YYYYMMDDTHHMMSSZ>.<ext>"`.
  - `buildWhisperArgs(audioPath: string, outDir: string, model: string): string[]`: `[audioPath, "--model", model, "--language", "en", "--output_format", "txt", "--output_dir", outDir, "--fp16", "False"]`.
  - `VoiceDeps` = `{ freeBytes(dir: string): Promise<number>; runWhisper(args: string[], timeoutMs: number): Promise<void>; now(): Date }`.
  - `transcribeUpload(roots: {questions: string}, doc: string, mime: string, audio: Uint8Array, deps: VoiceDeps): Promise<string>`: returns the trimmed transcript.
  - Constants `MAX_AUDIO_BYTES = 25 * 1024 * 1024`, `MIN_FREE_BYTES = 500 * 1024 * 1024`, `WHISPER_TIMEOUT_MS = 4 * 60_000`.
- Consumes: `assertDocName`, `getPendingQuestions` from `questions.ts`.

`transcribeUpload` order (this order is the spec's guarantee, so it is fixed): `assertDocName` → the set must be pending with questions ready (`getPendingQuestions`; `questions === null` gives `` `questions for ${doc} are not ready yet` ``) → size check → `freeBytes(questions)` ≥ `MIN_FREE_BYTES`, else `"Not enough disk space on the Mac to save your note"` → acquire the lock `questions/audio/.transcribing` with an exclusive create (`wx`; a lock older than 10 minutes counts as stale and is replaced), else `"Still transcribing your last note"` → write the audio to `questions/audio/<audioFileName>` → `runWhisper` into a fresh temp dir → read `<basename-without-ext>.txt` → remove the temp dir and the lock (`finally`). The audio file is never removed.

- [ ] **Step 1: Write failing tests** in `voice.test.ts`, using a temp `questions` root with one pending set and fake `VoiceDeps`:
  - `audioExtension("audio/mp4;codecs=mp4a.40.2")` is `"m4a"`; `audioExtension("video/mp4")` throws.
  - `audioFileName("story.md", new Date("2026-12-06T11:32:41Z"), "m4a")` is `"story-20261206T113241Z.m4a"`.
  - `buildWhisperArgs("/a.m4a", "/o", "small.en")` deep-equals the array above.
  - `it("returns the transcript whisper wrote")`: the fake `runWhisper` writes `"  Hello there.\n"` to the expected txt; the result is `"Hello there."`.
  - `it("keeps the audio when transcription fails")`: `runWhisper` rejects; `transcribeUpload` rejects with `/Couldn't transcribe/`; the audio file exists; the lock is gone.
  - `it("refuses a second note while one is transcribing")`: lock file present and fresh; rejects with `"Still transcribing your last note"`; no audio written.
  - `it("refuses before writing anything when the disk is nearly full")`: `freeBytes` gives `100 * 1024 * 1024`; rejects with the disk message; `questions/audio` holds no files.
  - `it("refuses audio over 25 MB")`, `it("refuses a doc with no pending set")`.
- [ ] **Step 2: Run** `npm run test:lib`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `voice.ts`.** Wrap whisper failure as `` `Couldn't transcribe: ${reason}. Your recording is saved, try again.` ``. Then the route: operator-gated (404 otherwise), reads `request.formData()` (`doc` string, `audio` File), calls `transcribeUpload` with real deps. `freeBytes` uses `fs.statfs` (`bavail * bsize`). `runWhisper` uses `execFile(process.env.WHISPER_BIN ?? default, args, {timeout, env: {...process.env, PATH: "/opt/homebrew/bin:" + process.env.PATH}})`, with model `process.env.WHISPER_MODEL ?? "small.en"`. Responds `{ok: true, transcript}`, or `{error}` with status 409 for the lock and for `already written without your view`, 507 for disk, 400 for caller mistakes, 500 otherwise. Add `questions/audio/` to the ssnn-outputs `.gitignore`.
- [ ] **Step 4: Run** `npm run test:lib`, `npx tsc --noEmit`. Expected: pass. Then do a real check with the worktree on a spare port (`npx next dev --webpack -p 3101` with `SANDBOX_ADMIN=1`; never :3000): record a 2-minute test clip with `say -o /tmp/... --data-format=aac` (or any m4a), `curl -F doc=... -F audio=@clip.m4a` against a scratch pending set in a temp `SSNN_OUTPUTS_ROOT`, and **time it**. If `small.en` takes over 60s for 2 minutes of audio, change the default to `base.en` (whisper downloads it once) and note the timings in the commit message.
- [ ] **Step 5: Commit** `voice.ts`, `voice.test.ts`, the route: `feat(desk): voice note upload transcribed locally with whisper`. Commit `.gitignore` in the ssnn-outputs worktree: `chore: keep voice notes out of git`.

### Task 4: Record-and-send card (sandbox-daily)

**Files:**
- Create: `src/lib/desk/take.ts` (pure helpers)
- Test: `src/lib/desk/take.test.ts`
- Modify: `src/app/admin/desk/QuestionCard.tsx`

**Interfaces:**
- Produces (from `take.ts`): `canRecord(deadlineAt: string, now: Date): boolean` (true only with ≥10 minutes left), `formatElapsed(ms: number): string` (`"0:42"`, `"4:59"`), `RECORDING_CAP_MS = 5 * 60_000`, and `takeErrorMessage(status: number, error: string): string` (409 + `already written…` gives `"Too late: this story was written without your view"`; any other error is passed through unchanged).
- Consumes: Task 2 route `take` action; Task 3 route `POST /admin/desk/questions/voice` (multipart `doc`, `audio`) → `{transcript}`.

- [ ] **Step 1: Write failing tests** in `take.test.ts`:
  - `canRecord` with 10:00 left is true, with 9:59 left false, and with an unparseable deadline false.
  - `formatElapsed(42_000)` is `"0:42"`; `formatElapsed(299_000)` is `"4:59"`.
  - `takeErrorMessage(409, "already written without your view: x")` gives the too-late text; `takeErrorMessage(400, "take for a.md is empty")` is unchanged.
- [ ] **Step 2: Run** `npm run test:lib`. Expected: FAIL.
- [ ] **Step 3: Implement** `take.ts`, then the card, matching the spec's sketch:
  - Questions render as a plain list under "Things worth covering (optional):". The five answer textareas are removed.
  - Record/Stop toggle with the elapsed timer. It auto-stops at `RECORDING_CAP_MS`. It is hidden, with a one-line reason, when `!canRecord(...)`, when `MediaRecorder` is missing, or after mic permission is denied.
  - Pick the first supported type from `["audio/mp4", "audio/webm"]`.
  - On stop: show "Transcribing…" and POST the blob. On success, fill the take textarea. On error, show it inline and keep the blob, so "Try again" re-posts the same blob.
  - An `<audio controls>` element plays the local blob URL. "Re-record" replaces the blob and the transcript; if the textarea differs from the last transcript, it asks inline first (no `confirm()`).
  - "Send my take" is disabled while the take is blank or busy, and posts `{doc, action: "take", text}`. "Write without my view" stays as today.
  - Every error is visible on the card. No console-only failures.
- [ ] **Step 4: Run** `npm run test:lib`, `npx tsc --noEmit`, `npx eslint src/app/admin/desk src/lib/desk`. Expected: clean. Check in the browser on :3101: the card renders, and the record controls appear (desktop Chrome).
- [ ] **Step 5: Commit** the three files: `feat(desk): record one voice take per story`.

### Task 5: Real-phone check and hand-over

- [ ] Ask SanSan to open the worktree build on his iPhone. Serve it from :3101 over Tailscale only if he agrees to a temporary `tailscale serve` on another port; otherwise check after the merge. Record a real take, confirm the transcript appears and edits, Send, then confirm `<doc>.position.json` holds `text` and the writer's next run logs the position.
- [ ] Update `~/brain/PROJECTS.md` and commit in `~/brain`.
- [ ] Ask SanSan before merging either branch into the live checkouts.

*Last updated: 2026-12-06*
