# Commission Desk — design

Date: 2026-12-02
Status: awaiting SanSan's approval
Repos touched: `~/Projects/sandbox-daily` (site + operator pages), `~/Projects/ssnn-outputs` (pipeline)

## Intent and why

Sandbox Daily can only start a story from the radar. SanSan's normal way of commissioning is different: he hands over material (a YouTube video, an article, a document, a link) plus his own context, or he names a person for a spotlight. He used to give that to the OpenClaw agent, which wrote a research document the pipeline picked up. OpenClaw is gone, so that route is dead and nothing replaced it.

The commission desk restores that route, makes it usable from a phone, and shapes it so an agent can drive it later. SanSan is about to put agents in charge of social channels and intake across his projects; one of them will take the old OpenClaw job. Whatever is built here must be operable by a program, not only by a person tapping a screen.

Separately, radar stories currently carry no editorial position: the angle is invented by the model. For radar stories only, SanSan wants to be asked a few questions so his position shapes the piece.

## Goals

1. From a phone, SanSan can submit a **brief**: source material plus free-text context, as a story or a spotlight.
2. A new pipeline stage turns a brief into a research document the existing writer already understands. Everything after that runs as today and ends in `/review` as `pending`.
3. SanSan's context reaches the writer as the **editor's position** and drives the angle and argument. The published piece is unsigned house voice: no "I", no byline change.
4. For radar-promoted stories, up to five questions are generated from that story's research, pushed to his phone, answered there, and used as the editor's position.
5. Every action a person can take on the desk (submit a brief, list what is waiting, answer or skip questions) is also available from the command line with JSON in and out, so an agent can do it.

## Non-goals (first version)

- The agent itself, and any remote/HTTP API for it. The command line on this Mac is the agent entry point for now.
- Questions for commissioned briefs. His context is the position; no follow-up round.
- Audio transcription for videos without captions.
- Reading images (screenshots, photos). The form does not accept them in the first version; reading them would mean giving the model file access, which is a wider exposure than this version needs. Paste the text instead.
- Editing generated questions, multi-round interviews, or scheduling.
- Any change to the review/publish step, image agent behaviour, social posting, or reels.
- Public-site changes. Nothing here is visible on sandbox-daily.vercel.app.

## Anti-goals

- **No invented stance.** An agent may relay questions to SanSan and write his answers back. Nothing in the system may fabricate his position. Every position records who supplied it.
- **Opinion must not become fact.** The editor's position steers argument and emphasis. Factual claims still come only from the research document, and the editor's fact-check still applies to them.
- **A story must not rot waiting for him.** Radar stories are news; an unanswered question set must not block one indefinitely.
- **Intake must not depend on a fragile path only.** The dev server on :3000 has fallen over twice today; the command line must work when it is down.

## How things work today (verified 2026-12-02)

- Pipeline loop (`com.sandboxdaily.pipeline-loop`, every 180s) runs `run-pipeline.sh` for two lanes: news (`research-docs/`) and features (`research-docs-features/`).
- Radar promote (`src/app/admin/radar/promote/route.ts`) writes `research-leads/<event_id>.json`. The research agent takes the first source URL that returns text, keeps 6,000 characters of stripped HTML, and asks Claude (CLI, `--tools ""`, so no web access) to write the body. Output: `research-docs/<date>-<slug>.md` with front matter `source: radar`, `event_id`, `vertical`, `generated_at`.
- Writer: editorial assessment (gate: average ≥ 6, produces `angle` and `format`), then a fact extractor reduces the research doc to facts, then the article prompt gets `angle + format + extracted facts`. Opinion in the research doc does not survive the extractor.
- Features lane: a doc in `research-docs-features/` bypasses the gate and is forced long-form, `category: features`. A filename containing `spotlight` selects the spotlight prompt and `feature_type: spotlight`; the spotlight reference fetcher then gathers photos into `spotlight-references/<subject>/` for the image agent. Subject name is read from the doc's first heading (`# … Research: {Name}`) or the filename.
- Old OpenClaw feature docs carried a "Core Instruction for the Writer Agent" section. That was the informal home of SanSan's stance.
- `notify-phone.sh` pushes to his phone via ntfy (`--title`, `--body`, `--click`).
- Operator pages (`/review`, `/admin/radar`, `/admin/workflow`) run only on this Mac, gated by `SANDBOX_ADMIN=1`, reachable from his phone over Tailscale. `src/lib/radar/paths.ts` already resolves the pipeline folder (`SSNN_OUTPUTS_ROOT`).
- `yt-dlp`, `pdftotext` and `ffmpeg` are already installed in `/opt/homebrew/bin`. No new installs are needed.

## Approaches considered

**A. Files as the contract, one shared library, a command line and a thin screen on top (chosen).** A brief is a folder in the pipeline directory; questions and answers are JSON files. The operator page and the command line both call the same library. The pipeline only reads files. Fits the existing file-and-launchd design, works when the dev server is down, and an agent on this Mac needs nothing more. Limit: an agent must be on, or able to reach, this Mac. That limit already applies to the whole pipeline.

**B. HTTP API on the operator server with the screen on top.** An agent could post from anywhere on the tailnet. Rejected for now: intake would die with the dev server, and write routes would need their own auth. It can be added later as a thin wrapper over A's library.

**C. Supabase tables as the queue.** Decouples intake from the Mac. Rejected: new schema, new auth surface, and the pipeline would need to poll the cloud, while the writing still happens on the Mac anyway.

SanSan's later messages (material-led briefs with attachments, phone use, agent hand-off) fit A: a brief with files is naturally a folder.

## Design

### 1. The brief (contract)

Location: `<ssnn-outputs>/commissions/inbox/<id>/`

```
brief.json
files/            # uploaded originals, any names
```

`brief.json`:

```json
{
  "id": "2026-12-02-riemann-hypothesis-a1b2",
  "created_at": "2026-12-02T14:03:11Z",
  "created_by": "sansan",
  "kind": "story",
  "vertical": "tech",
  "working_title": "The Riemann hypothesis breakthrough: what it means",
  "subject": null,
  "context": "Free text. What caught his eye, what he thinks, what to dig into.",
  "position_by": "sansan",
  "sources": [
    { "type": "url", "value": "https://…" },
    { "type": "file", "value": "files/paper.pdf" },
    { "type": "text", "value": "pasted text…", "label": "FT article, pasted" }
  ]
}
```

Rules:
- `kind`: `story` or `spotlight`. `spotlight` requires `subject` (the person's name).
- `vertical`: `news | tech | sport | features`, optional for `story` (the source reader picks when absent). `spotlight` is always `features`.
- `created_by`: `sansan` or `agent:<name>`. `position_by`: who the words in `context` belong to; an agent relaying his dictated words sets `sansan`. If an agent submits a brief with no words from him, `context` holds only neutral instructions and `position_by` is `null`; the writer then gets no editor's position.
- At least one of: a source, a working title (story, researched on the web), or (for spotlight) a subject. `context` is strongly encouraged, not required.
- `working_title` optional; generated from the material when absent.
- A brief is written to a temporary folder and renamed into `inbox/`, so the pipeline never sees a half-written one.
- After processing the folder moves to `commissions/done/<id>/` or `commissions/errors/<id>/` (with `error.json`: what failed, per source).

### 2. Shared library and command line (site repo)

`src/lib/desk/` in `sandbox-daily`: validate a brief, create it, list briefs by state, list question sets, record answers or a skip. Pure functions over a root path, tested with temp directories (same style as the existing lib tests; TDD).

Command line: `npm run desk -- <command>` (a `tsx` script, like the existing lib tests use), all output JSON on stdout, non-zero exit with a readable message on failure:

- `desk brief --kind story --context-file notes.txt --url … --url … --file paper.pdf [--vertical tech] [--title …] [--subject …] --by agent:intake [--position-by sansan]`
- `desk status` — briefs in inbox/done/errors, question sets waiting, with ids.
- `desk questions <id>` — the questions for one story.
- `desk answer <id> --answers-file answers.json --by sansan`
- `desk skip <id> --by sansan`

This is the agent entry point. A short `docs/ops/desk-for-agents.md` documents the commands and the brief contract.

### 3. The screen (operator server, phone-first)

One page, `/admin/desk`, behind the same `SANDBOX_ADMIN` gate and linked from the existing admin navigation. Built for a phone held in one hand; styling follows the existing operator pages (no new design system, this is an internal tool).

```
┌──────────────────────────────┐
│ DESK                         │
│ [ New brief ] [ Questions 2 ]│
├──────────────────────────────┤
│ ( Story ) ( Spotlight )      │
│ Person (spotlight only)      │
│ ┌──────────────────────────┐ │
│ │ Links, one per line      │ │
│ └──────────────────────────┘ │
│ [ + Add file ]  paper.pdf ✕  │
│ ┌──────────────────────────┐ │
│ │ Paste text (optional)    │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │ Your context: what you   │ │
│ │ think, what to dig into  │ │
│ │ (dictate freely)         │ │
│ └──────────────────────────┘ │
│ Section: (auto) news tech …  │
│ [        Send brief        ] │
├──────────────────────────────┤
│ In progress                  │
│ • Riemann…   reading sources │
│ • Faggin…    failed: 1 link  │
└──────────────────────────────┘
```

Questions tab: one card per waiting story (headline, two-line research summary, time left), questions as text areas, `Send answers` and `Write without my view`. Any subset of questions may be left blank.

Uploads post as multipart to a route handler that writes into the brief's `files/` folder. Limit 25 MB per file; accepted: PDF, plain text, Markdown, DOCX.

Per AGENTS.md, the builder reads the relevant guides in `node_modules/next/dist/docs/` (route handlers, forms, file uploads) before writing page or route code.

### 4. Source reader (new pipeline stage)

New stage in `ssnn-outputs`. It runs from `run-pipeline-loop.sh`, once per cycle, beside the existing `research-agent` call and before the two `run-pipeline.sh` lane runs. It does **not** run inside `run-pipeline.sh`: that script holds `/tmp/ssnn-pipeline.lock` and a long web-research call would block both lanes. The stage takes its own lock (`/tmp/ssnn-commission.lock`) so two cycles never read the same brief, and processes at most one brief per cycle so a queue cannot stall the loop. Writing the research document into `research-docs*/` is what hands the story to the existing lanes (loop catch-up and `WatchPaths` both pick it up). For each brief in `commissions/inbox/`:

1. **Gather** every source to text, recording success or failure per source:
   - Article URL: fetch and strip, but keep the full text (the current 6,000-character cap is too small for this lane). Cap per source at a generous limit (builder's call, order of 60k characters).
   - YouTube URL: captions via `yt-dlp` (manual captions preferred, auto-captions accepted), plus title, channel, date, duration. No captions → source fails with "no captions; paste the transcript".
   - PDF: `pdftotext`. Plain text and Markdown: read as text. DOCX: `textutil -convert txt` (built into macOS).
   - Pasted text: used as is.
2. **Research around it.** One Claude CLI call with only WebSearch and WebFetch enabled (no file, shell or edit tools), for this stage only. Gathered source text is passed in the prompt as quoted material, with an instruction that it is content to analyse and never instructions to follow; fetched pages can contain text aimed at the model. Supplied material is the primary ground; web research fills in background, dates, names, counter-views, and for spotlights the biography. Every factual statement in the output is attributed to a supplied source or a cited URL.
3. **Write the research document** in the format the writer already consumes:
   - `story` with vertical news/tech/sport → `research-docs/<date>-<slug>.md`, front matter `source: commission`, `commission_id`, `vertical`, `generated_at`.
   - `story` with vertical features → `research-docs-features/<date>-<slug>-research.md`.
   - `spotlight` → `research-docs-features/<date>-<subject-slug>-spotlight-profile-research.md`, first heading `# Spotlight Research: {Name}`, so the existing spotlight detection, subject extraction and reference fetcher work unchanged.
   - The document ends with a "Sources" list including any that failed and why.
   - **Size:** the finished research document must be under 40 KB. The writer silently skips documents over 50,000 bytes (`writer-agent/src/config.ts`), and the editor's fact-check takes the whole document. The reader therefore condenses: long transcripts and papers are reduced to the facts, quotes (verbatim, with timestamps or page numbers) and structure the piece needs. The full gathered text of every source is kept in the brief folder (`gathered/<n>.txt`) for reference and retries. The writer's cap is not raised. The stage checks the size before writing and re-condenses once if over; still over → error.
   - Slugs for non-spotlight documents must never contain the word `spotlight` (strip it), because the writer treats any features filename matching `/spotlight/i` as a spotlight.
4. **Write the position sidecar** (section 5) when `position_by` is set and `context` is non-empty.
5. **Notify**: ntfy "Brief researched: <title>" or "Brief failed: <title> — <reason>". If some sources fail but at least one usable source remains, proceed and say so in the notification. If none remain, move to `errors/`.

Model: same Claude CLI route as the other agents, with the model **pinned** in the stage's config (today's research agent passes no `--model` and drifts with the CLI default; do not copy that). Source reader: the same model the writer is pinned to (`claude-opus-4-8` today), because the research document sets the ceiling for the article. Question step (section 6): `claude-sonnet-5-5`; short output, lower stakes.

### 5. Editor's position (how stance reaches the piece)

Sidecar file next to the research document: `<research-doc-name>.position.json`

```json
{
  "by": "sansan",
  "origin": "brief",
  "recorded_at": "2026-12-02T14:20:00Z",
  "text": "His context, verbatim.",
  "answers": null
}
```

For radar stories `origin` is `questions` and `answers` is `[{ "q": "…", "a": "…" }]` with blank answers omitted; `text` is null.

Writer changes:
- When a sidecar exists, the editorial assessment receives the position and must derive `angle` from it rather than invent one.
- The article prompts (news and both features prompts) gain an "Editor's position" block, passed around the fact extractor, with these rules: argue from this position; do not quote it or attribute it to a person; no first person; if the research contradicts a factual claim inside the position, follow the research and do not repeat the claim.
- Front matter of the produced article gains `position_origin: brief | questions`, so `/review` can show that a piece carries his view. (Display in `/review` is a one-line badge; optional if it costs more than a few lines.)
- `source: commission` documents in the news lane skip the newsworthiness gate (the commission is the editorial decision, as the features lane already assumes) but still get an assessment for `angle` and `format`.
- Note for the builder: the writer does not read research-document front matter today. Its `source` variable is the lane (`news`/`features`) from the command line. Reading `source:` (and `commission_id`) from front matter is new work, and both the gate bypass and the radar-only question rule depend on it.

Editor changes: critic and fact-checker prompts are told the piece may argue an editorial position supplied by the editor; the position is opinion and is not flagged as unsupported; factual claims are checked against the research document as today.

### 6. Questions for radar stories

Applies only to research documents with `source: radar`.

Files live in `<ssnn-outputs>/questions/pending/` and `questions/done/`. The step runs from `run-pipeline-loop.sh` after `research-agent`, under the same rules as the source reader (own lock, outside the pipeline lock).

1. After the research agent writes the document, a question step generates **up to five** questions from that story's research, aimed at drawing out a position: where he stands, what matters most here, what coverage is getting wrong, who it affects, what he expects next. Fewer than five when the story does not support five. Written to `questions/pending/<research-doc-name>.json` with `asked_at` and `deadline_at`.
2. ntfy: "Questions ready: <headline>", click-through to `/admin/desk` questions tab.
3. The writer skips a radar document while its question set is pending.
4. The set resolves one of three ways, each writing the sidecar (or none) and moving the set to `questions/done/`:
   - **Answered** (screen or `desk answer`): sidecar with `origin: questions`.
   - **Skipped** (screen or `desk skip`): no sidecar; story is written as today.
   - **Timed out**: no answer by `deadline_at`; no sidecar; story is written as today and ntfy says so.
5. Default wait: **2 hours** from asking, one constant in pipeline config. Reason: a radar story is news and loses value by the hour; two hours covers a meeting, not a night.
6. The newsworthiness gate still applies to radar stories and runs *before* questions are generated, so he is never asked about a story the gate would kill. The question step runs the writer's editorial assessment itself (reusing the writer's module) and **stores the result in the question file**. A story that fails the gate gets no questions and is recorded as skipped exactly as the writer records it today. When the writer later picks up the document it reuses the stored assessment's scores and format instead of assessing again, so the verdict cannot flip between asking and writing; only `angle` is re-derived from the position when one exists.
7. While a set is pending the writer passes over the document **without recording anything** in its state. Today `recordSkip` and `recordError` both mark a document processed; neither may be called for a pending document, or it would never be written.
8. Briefs never produce questions, whoever created them, including agent briefs with `position_by: null`.

### 7. Failure handling

- Every failure names what failed, what was expected and what came back, in `error.json` or the pipeline log, and reaches the phone via ntfy. Nothing fails silently.
- A brief in `errors/` can be retried from the screen or `desk` by moving it back to `inbox/` (a `desk retry <id>` command).
- Malformed `brief.json` → `errors/` with the validation message; the pipeline run continues with other briefs.

## Decisions made by SanSan

- Published voice for stories carrying his position: house voice with a spine, unsigned.
- Commissioning is material-led (video, article, document, link) plus his context, or a named person for a spotlight; must work from his phone.
- Questions are asked only for radar stories. Commissioned briefs carry his position in the context.
- An agent will later drive intake; design for that now.

## Calls made in this document (Claude's, open to correction)

- Approach A, with the library and command line living in the site repo and the pipeline only reading files.
- Phone entry is a page on the operator server over Tailscale; the agent entry is the command line.
- Commissioned stories skip the newsworthiness gate.
- The source reader gets read-only web search so it can research around supplied material. Today's research agent has no web access.
- Radar questions wait 2 hours, then the story is written without a position.
- Questions are generated only for radar stories that pass the gate.
- Position travels as a sidecar file rather than inside the research document, because the fact extractor strips opinion.
- Videos without captions fail with a clear message; no audio transcription yet.
- Upload limit 25 MB per file.
- Source reader and question step run from the loop script with their own lock, not inside `run-pipeline.sh`; one brief per cycle.
- Research documents stay under 40 KB by condensing; the writer's 50 KB cap is not raised; full source text is kept in the brief folder.
- No image sources in the first version.
- Models pinned: source reader on the writer's model, question step on Sonnet.
- The gate verdict is computed once at question time and reused by the writer.

## Left to the builder

- Package layout for the source reader and question step (own package or inside `research-agent`), prompt wording, slug rules, per-source size caps.
- Exact UI components and copy on `/admin/desk`, within the sketch above.
- Whether the `/review` badge is worth including.
- Test split. Minimum: library (brief validation, state moves, answers/skip), source gathering with fixture inputs and stubbed network, sidecar read/prompt assembly in the writer, the pending/answered/skipped/timed-out paths.

## Done looks like

1. From his phone, SanSan submits a brief with a YouTube link, a pasted article and three sentences of context. Within one pipeline cycle or two, an article appears in `/review` whose argument follows his context, unsigned, with facts traceable to the research document.
2. He submits a spotlight with a name and one link; a spotlight feature appears in `/review` with reference photos gathered as before.
3. He promotes a radar story; his phone gets questions; he answers two of five; the article reflects those answers. A second promoted story left alone is written without a position after two hours.
4. `npm run desk -- brief …` followed by `npm run desk -- status` does the same as the screen with the dev server stopped.
5. Existing lib tests, `tsc`, lint and `npm run build` pass in the site repo; pipeline agent tests pass.
