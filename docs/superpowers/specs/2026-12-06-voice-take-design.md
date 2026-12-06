# Voice take on the desk — design

Date: 2026-12-06 · Status: draft for SanSan's approval

## Intent

SanSan promotes radar stories so the articles carry his view. Today the desk asks him five typed questions per story, and many of them ask him to make editing calls ("which should lead?", "how hard should we press that conflict?"). On a phone that's too much work, so he skips them and the article goes out with no position. He wants to talk instead: **one voice note per story**, in his own words, with a few questions on screen as optional prompts to speak to.

Success = he records a take on most promoted stories, and the article's argument visibly comes from it.

## Goals

- One voice note per story, recorded on the desk from his iPhone.
- Transcribed locally on the Mac; the transcript is shown and editable before sending.
- The questions become prompts: at most 3, asking what he thinks, never editing calls.
- The transcript reaches the writer as the piece's position, using the existing `text` field.

## Non-goals

- Anything on Vercel. The desk stays a Mac-only operator surface (`SANDBOX_ADMIN=1`), reached over Tailscale.
- Cloud transcription or any new paid service.
- Voice for commission briefs (could reuse this later).
- Changing the 2-hour hold or the writer's prompt.

## Anti-goals

- A transcript reaching the writer that SanSan didn't see and send.
- A failed upload or transcription that looks like it worked.
- Losing a recording because transcription failed.

## Approaches considered

- **A. One voice note per story, with questions as prompts. Chosen by SanSan.** One recording, one transcript, one send.
- B. A voice answer per question. Rejected: five recordings per story is the same burden he's escaping.
- C. iPhone keyboard dictation into one box. Rejected as the feature: it stops on pauses, there's nothing to re-listen to, and it doesn't feel like a voice note. It still works anyway, because the transcript box is a normal text box.

## What exists (verified 2026-12-06)

- Desk: `src/app/admin/desk/QuestionCard.tsx`, API `src/app/admin/desk/questions/route.ts`, logic `src/lib/desk/questions.ts`. `answerQuestions` writes `<doc>.position.json` beside the research doc with `{by, origin: "questions", recorded_at, text: null, answers}`, and `skipQuestions` resolves without one.
- Writer `writer-agent/src/position.ts`: `renderPosition` already prefers non-empty `text` over `answers`, so **no writer change is needed**.
- Question step `question-agent/src/prompts.ts` (`MAX_QUESTIONS` in config, currently 5).
- On the Mac: openai-whisper CLI at `~/Library/Python/3.9/bin/whisper`, models `base.pt` and `small.en.pt` cached in `~/.cache/whisper`, ffmpeg at `/opt/homebrew/bin/ffmpeg`.
- Operator server: `scripts/operator-server.sh`, `next dev` on :3000, PATH `/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin` (no whisper on it, so call it by absolute path). Phone reaches it at `https://sandboxs-mac-mini.tailcb630f.ts.net:8443`. That's a secure context, so `MediaRecorder` and the mic are allowed in iOS Safari.

## Design

### Desk card (QuestionCard)

```
China tested a space-based weapon             1h 40m left
Things worth covering (optional):
 · Is "Sputnik moment" fair, or overblown?
 · Should the contractor's conflict of interest matter?
 · What should Washington actually do?
        [ ● Record ]        → while recording: [ ■ Stop  0:42 ]
Transcribing… (spinner)
Your take (edit if needed)
 ┌──────────────────────────────────────────────┐
 │ Honestly I think the Sputnik framing is…     │
 └──────────────────────────────────────────────┘
 [ ▶ play back ]  [ Re-record ]
[ Send my take ]   [ Write without my view ]
```

- The questions show as a plain list (prompts), not as answer boxes.
- Record is tap to start and tap to stop (holding a button for a two-minute take is awkward). Show elapsed time. Hard stop at **5:00**.
- After stopping: upload, show "Transcribing…", then fill the take box with the transcript. Re-recording replaces both the audio and the transcript (warn if the box has edits).
- The take box is an ordinary textarea, so typing or keyboard dictation also works with no recording.
- **Send my take** is enabled when the box isn't blank. **Write without my view** works as today.
- Errors show inline in plain words ("Couldn't transcribe: …, your recording is saved, try again"), never only in the console. (The radar list's console-only failures are why "Promote did nothing" went unexplained today.)
- If the mic is refused or `MediaRecorder` is missing, hide Record and say why. The text box still works.

### Upload and transcription

- New route `POST /admin/desk/questions/voice` (operator-gated like the others), multipart body: `doc` + `audio`.
- Validate `doc` with `assertDocName`. The set must be pending and its questions ready. Reject audio over 25 MB.
- Save the audio to `questions/audio/<doc-without-.md>-<timestamp>.<ext>` (ext from the MIME type; iOS gives `audio/mp4`). The audio is kept, never deleted by this feature.
- Run whisper synchronously in the request: `<WHISPER_BIN> <file> --model <WHISPER_MODEL> --language en --output_format txt --output_dir <tmp> --fp16 False`. `WHISPER_BIN` defaults to the absolute path above, `WHISPER_MODEL` defaults to `small.en`. The child's PATH must include `/opt/homebrew/bin` for ffmpeg. Timeout 4 minutes.
- Respond `{ok: true, transcript}` or `{error}` with a readable message. **This route doesn't resolve the set.**

### Sending the take

- The existing `questions` route gets a third action, `take`, with `{doc, text}`. Logic: `sendTake(roots, doc, text, by, now)` in `src/lib/desk/questions.ts`. A trimmed empty text is an error, not a skip. An `agent:` caller is refused (same rule as answers: a position must be the editor's own words). It writes the position sidecar `{by, origin: "questions", recorded_at, text, answers: null}` and resolves the set as `answered`, with the same rollback behaviour as `answerQuestions`.
- `answer` and `skip` stay for the `npm run desk` CLI and agents.

### Better questions (question-agent)

- `MAX_QUESTIONS` 5 → 3.
- Prompt: the questions are prompts for a spoken take. Each asks what he **thinks** (his stance, who's right or wrong, what matters, what should happen next). Banned: questions about how to write or structure the piece (what to lead with, how much weight to give an angle, how hard to press a point, whether something deserves its own section). Keep the existing rules (story-specific, not answerable from the research, never pad, JSON array output).
- Push copy: "Record your take on: <headline>" (wording change only, same link).

## Constraints

- TDD; TS strict; no `any`; named exports; no new npm dependency (`MediaRecorder` and `FormData` are built in; whisper and ffmpeg are already installed).
- Don't restart the :3000 server. Code changes reach it through `next dev` hot reload. `next.config` stays untouched.
- Stage explicit paths. No push without SanSan's word.

## Left to the builder

- Component structure inside QuestionCard; recording state machine details.
- Exact whisper flags beyond the above. **Measure** a 2-minute iPhone note with `small.en` on this Mac. If it takes over 60s, default to `base.en` instead (download it once) and note the timing in the plan.
- How playback is wired (an `<audio>` element pointed at the uploaded file via a small GET route, or the local blob URL, which is simpler).

## Calls made after the builder check (mine, for SanSan to check)

- **Late takes:** Record is disabled when under 10 minutes are left on the hold. If Send still arrives after the timeout claimed the set, the transcript stays on screen with a plain message ("Too late: this story was written without your view"). The audio stays saved. There's no late-take path into the pipeline.
- **Audio location:** `questions/audio/` in ssnn-outputs is not tracked by git today (all of `questions/` is untracked). Add `questions/audio/` to its `.gitignore` explicitly, so a later `git add` can never pick up recordings.
- **Who can send a take:** only through the operator route, which sets `by = "sansan"`. The `npm run desk` CLI gets no `take` action, so agents can't produce a position.
- **One transcription at a time:** the voice route holds a lock file. A second upload while one is running gets a 409 with "Still transcribing your last note". "Try again" re-uploads the recording held on the phone (no server-side re-transcribe route).
- **Existing sets:** the cap of 3 applies to newly generated sets. Older pending sets show all their questions as prompts.
- **Free space:** before saving, the voice route checks free space. Under 500 MB it refuses with a readable error.

## Open risks

- iOS Safari `MediaRecorder` quirks (MIME type, background tab stops recording). Test on the real phone before calling it done.
- Long notes over the 4-minute transcription timeout: the 5-minute recording cap and a measured model choice should keep it inside.

*Last updated: 2026-12-06*
