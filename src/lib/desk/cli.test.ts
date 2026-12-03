import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runDesk, type DeskDeps } from "./cli";
import { deskRoots } from "./paths";
import type { Brief } from "./brief";

const tempRoot = () => fs.mkdtemp(path.join(os.tmpdir(), "desk-cli-"));

const depsFor = (outputsRoot: string, overrides: Partial<DeskDeps> = {}): DeskDeps => ({
  outputsRoot,
  readFile: (p) => fs.readFile(p),
  now: () => new Date("2026-12-02T10:00:00.000Z"),
  ...overrides,
});

const inboxIds = async (root: string) =>
  fs.readdir(path.join(deskRoots(root).commissions, "inbox"));

test("brief with a url and context creates an inbox folder and prints the brief", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--by", "agent:test", "--kind", "story", "--url", "https://example.com/a", "--context", "angle: why now", "--position-by", "none"],
    depsFor(root)
  );
  assert.equal(result.code, 0);
  assert.equal(result.stderr, "");
  const brief = JSON.parse(result.stdout) as Brief;
  assert.deepEqual(await inboxIds(root), [brief.id]);
  assert.equal(brief.context, "angle: why now");
  assert.deepEqual(brief.sources, [{ type: "url", value: "https://example.com/a" }]);
});

test("--file copies the bytes into files/ under the basename", async () => {
  const root = await tempRoot();
  const src = path.join(await tempRoot(), "notes.txt");
  await fs.writeFile(src, "raw bytes");
  const result = await runDesk(["brief", "--by", "agent:test", "--kind", "story", "--file", src], depsFor(root));
  assert.equal(result.code, 0);
  const brief = JSON.parse(result.stdout) as Brief;
  const copied = path.join(deskRoots(root).commissions, "inbox", brief.id, "files", "notes.txt");
  assert.equal(await fs.readFile(copied, "utf8"), "raw bytes");
  assert.deepEqual(brief.sources, [{ type: "file", value: "files/notes.txt" }]);
});

test("--text-file becomes a text source labelled with the basename", async () => {
  const root = await tempRoot();
  const src = path.join(await tempRoot(), "quote.md");
  await fs.writeFile(src, "a pasted quote");
  const result = await runDesk(["brief", "--by", "agent:test", "--kind", "story", "--text-file", src], depsFor(root));
  assert.equal(result.code, 0);
  const brief = JSON.parse(result.stdout) as Brief;
  assert.deepEqual(brief.sources, [{ type: "text", value: "a pasted quote", label: "quote.md" }]);
});

test("--context-file reads the file as the context", async () => {
  const root = await tempRoot();
  const src = path.join(await tempRoot(), "ctx.txt");
  await fs.writeFile(src, "context from file");
  const result = await runDesk(
    ["brief", "--by", "agent:test", "--kind", "story", "--url", "https://example.com", "--context-file", src, "--position-by", "none"],
    depsFor(root)
  );
  assert.equal(result.code, 0);
  assert.equal((JSON.parse(result.stdout) as Brief).context, "context from file");
});

test("--context together with --context-file is rejected", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--context", "a", "--context-file", "b"],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "use --context or --context-file, not both");
  assert.deepEqual(JSON.parse(result.stdout), { error: "use --context or --context-file, not both" });
});

test("--by sets created_by and --position-by none means null", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--context", "x", "--by", "agent", "--position-by", "none"],
    depsFor(root)
  );
  const brief = JSON.parse(result.stdout) as Brief;
  assert.equal(brief.created_by, "agent");
  assert.equal(brief.position_by, null);
});

test("brief without --by is rejected", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--kind", "story", "--url", "https://example.com", "--context", "x"], depsFor(root));
  const message = "--by is required: who is filing this brief (sansan, or agent:<name>)";
  assert.equal(result.code, 1);
  assert.equal(result.stderr, message);
  assert.deepEqual(JSON.parse(result.stdout), { error: message });
  assert.deepEqual(await fs.readdir(root), []);
});

test("a blank --by is rejected on brief, answer and skip like a missing one", async () => {
  const root = await tempRoot();
  const brief = await runDesk(["brief", "--kind", "story", "--url", "https://example.com/a", "--by", " "], depsFor(root));
  assert.equal(brief.code, 1);
  assert.equal(brief.stderr, "--by is required: who is filing this brief (sansan, or agent:<name>)");
  assert.deepEqual(await inboxIds(root).catch(() => []), []);
  for (const argv of [["answer", "story.md", "--answers-file", "/x.json", "--by", ""], ["skip", "story.md", "--by", "  "]]) {
    const result = await runDesk(argv, depsFor(root));
    assert.equal(result.code, 1);
    assert.equal(result.stderr, "--by is required: who gave these answers");
  }
});

test("--by is stored trimmed", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--kind", "story", "--url", "https://example.com/a", "--by", " agent:x "], depsFor(root));
  assert.equal((JSON.parse(result.stdout) as Brief).created_by, "agent:x");
});

test("a blank --position-by is an error, not null", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com/a", "--by", "agent:x", "--position-by", " "],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "position_by must be a name or null");
});

const POSITION_BY_NEEDED =
  '--position-by is required when a brief has context: name whose words they are, or "none" if they are only instructions';

test("a brief with context and no --position-by is rejected and files nothing", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--context", "his words", "--by", "sansan"],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.equal(result.stderr, POSITION_BY_NEEDED);
  assert.deepEqual(await inboxIds(root).catch(() => []), []);
});

test("a --context-file with text and no --position-by is rejected", async () => {
  const root = await tempRoot();
  const src = path.join(await tempRoot(), "ctx.txt");
  await fs.writeFile(src, "his words");
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--context-file", src, "--by", "sansan"],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.equal(result.stderr, POSITION_BY_NEEDED);
});

test("without context --position-by stays optional and position_by is null", async () => {
  const root = await tempRoot();
  for (const context of [[], ["--context", "   "]]) {
    const result = await runDesk(
      ["brief", "--kind", "story", "--url", "https://example.com", "--by", "sansan", ...context],
      depsFor(root)
    );
    assert.equal(result.code, 0, result.stderr);
    assert.equal((JSON.parse(result.stdout) as Brief).position_by, null);
  }
});

test("an agent name is refused as --position-by", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--context", "x", "--by", "agent:a", "--position-by", "Agent:a"],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "position_by cannot be an agent: a position is the editor's own words or null");
});

test("status reports unreadable question files without failing", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "a.md");
  const bad = path.join(deskRoots(root).questions, "pending", "b.md.json");
  await fs.writeFile(bad, "{not json");
  const result = await runDesk(["status"], depsFor(root));
  assert.equal(result.code, 0, result.stderr);
  const parsed = JSON.parse(result.stdout) as { questions: { doc: string }[]; unreadable_questions: string[] };
  assert.deepEqual(parsed.questions.map((s) => s.doc), ["a.md"]);
  assert.deepEqual(parsed.unreadable_questions, [bad]);
});

test("--position-by sets a named position owner", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--by", "agent:test", "--kind", "story", "--url", "https://example.com", "--position-by", "sansan"],
    depsFor(root)
  );
  assert.equal((JSON.parse(result.stdout) as Brief).position_by, "sansan");
});

test("spotlight flags map to subject, title and vertical", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--by", "agent:test", "--kind", "spotlight", "--subject", "Ada Lovelace", "--title", "Ada", "--vertical", "tech"],
    depsFor(root)
  );
  assert.equal(result.code, 0);
  const brief = JSON.parse(result.stdout) as Brief;
  assert.equal(brief.subject, "Ada Lovelace");
  assert.equal(brief.working_title, "Ada");
  assert.equal(brief.vertical, "features");
});

test("a flag value that looks like another flag counts as missing", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--kind", "--url", "https://a.com"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "missing value for --kind");
});

test("a single-value flag given twice is rejected", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--title", "A", "--title", "B", "--url", "https://a.com"],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "option given twice: --title");
});

test("an invalid brief returns the validation message in stderr and stdout.error", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--by", "agent:test", "--kind", "story"], depsFor(root));
  const message = "a story with no link, file or pasted text needs a topic: say what the story is about";
  assert.equal(result.code, 1);
  assert.equal(result.stderr, message);
  assert.deepEqual(JSON.parse(result.stdout), { error: message });
});

test("an unreadable file returns code 1 with the error and never throws", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--by", "agent:test", "--kind", "story", "--file", "/nope/missing.txt"], depsFor(root));
  assert.equal(result.code, 1);
  assert.match(result.stderr, /missing\.txt/);
  assert.equal((JSON.parse(result.stdout) as { error: string }).error, result.stderr);
});

test("a flag without a value is rejected", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--kind"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "missing value for --kind");
});

test("an unknown option is rejected", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--kind", "story", "--bogus", "1"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "unknown option: --bogus");
});

test("status on an empty pipeline folder returns empty lists", async () => {
  const root = await tempRoot();
  const result = await runDesk(["status"], depsFor(root));
  assert.equal(result.code, 0);
  assert.equal(result.stdout, '{"briefs":[],"questions":[],"unreadable_questions":[]}');
});

test("status lists created briefs", async () => {
  const root = await tempRoot();
  const created = JSON.parse(
    (await runDesk(["brief", "--by", "agent:test", "--kind", "story", "--url", "https://example.com"], depsFor(root))).stdout
  ) as Brief;
  const status = JSON.parse((await runDesk(["status"], depsFor(root))).stdout) as {
    briefs: { id: string; state: string }[];
    questions: unknown[];
  };
  assert.deepEqual(status.briefs.map((b) => [b.id, b.state]), [[created.id, "inbox"]]);
  assert.deepEqual(status.questions, []);
});

test("retry moves a failed brief back to the inbox", async () => {
  const root = await tempRoot();
  const failed = path.join(deskRoots(root).commissions, "errors", "b1");
  await fs.mkdir(failed, { recursive: true });
  const result = await runDesk(["retry", "b1"], depsFor(root));
  assert.equal(result.code, 0);
  assert.equal(result.stdout, '{"ok":true,"id":"b1"}');
  assert.deepEqual(await inboxIds(root), ["b1"]);
});

test("retry without an id is rejected", async () => {
  const root = await tempRoot();
  const result = await runDesk(["retry"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "retry needs a brief id");
});

test("retry of an unknown id returns the library error", async () => {
  const root = await tempRoot();
  const result = await runDesk(["retry", "ghost"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "no failed brief with id ghost");
});

test("an unknown command lists the valid ones", async () => {
  const root = await tempRoot();
  const result = await runDesk(["frobnicate"], depsFor(root));
  assert.equal(result.code, 1);
  const message = "unknown command: frobnicate (commands: brief, status, retry, questions, answer, skip)";
  assert.equal(result.stderr, message);
  assert.deepEqual(JSON.parse(result.stdout), { error: message });
});

test("a missing pipeline folder is reported for every command", async () => {
  const missing = path.join(await tempRoot(), "gone");
  for (const argv of [["status"], ["retry", "x"], ["brief", "--kind", "story", "--url", "https://example.com", "--by", "sansan"]]) {
    const result = await runDesk(argv, depsFor(missing));
    assert.equal(result.code, 1);
    assert.equal(result.stderr, `pipeline folder not found: ${missing}`);
  }
});

const seedQuestions = async (root: string, doc: string, questions: string[] | null = ["Q1?", "Q2?"]) => {
  const pending = path.join(deskRoots(root).questions, "pending");
  await fs.mkdir(pending, { recursive: true });
  await fs.writeFile(
    path.join(pending, `${doc}.json`),
    JSON.stringify({
      doc,
      headline: "H",
      summary: "S",
      asked_at: "2026-12-02T09:00:00.000Z",
      deadline_at: "2026-12-02T15:00:00.000Z",
      questions,
      assessment: null,
    })
  );
};

test("answer with a valid answers file returns ok and records the position", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  const file = path.join(await tempRoot(), "answers.json");
  await fs.writeFile(file, JSON.stringify(["yes", ""]));
  const result = await runDesk(
    ["answer", "story.md", "--answers-file", file, "--by", "sansan"],
    depsFor(root)
  );
  assert.equal(result.code, 0);
  assert.deepEqual(JSON.parse(result.stdout), { ok: true });
  const sidecar = JSON.parse(
    await fs.readFile(path.join(deskRoots(root).researchDocs, "story.position.json"), "utf8")
  );
  assert.deepEqual(sidecar.answers, [{ q: "Q1?", a: "yes" }]);
});

test("answer without --by fails saying who is needed", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  const file = path.join(await tempRoot(), "answers.json");
  await fs.writeFile(file, JSON.stringify(["yes"]));
  const result = await runDesk(["answer", "story.md", "--answers-file", file], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "--by is required: who gave these answers");
});

test("answer rejects an answers file that is not a JSON array of strings", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  const file = path.join(await tempRoot(), "answers.json");
  await fs.writeFile(file, JSON.stringify({ a: 1 }));
  const result = await runDesk(
    ["answer", "story.md", "--answers-file", file, "--by", "sansan"],
    depsFor(root)
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /answers file must be a JSON array of strings/);
});

test("skip moves the set to done and returns ok", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  const result = await runDesk(["skip", "story.md", "--by", "sansan"], depsFor(root));
  assert.equal(result.code, 0);
  assert.deepEqual(JSON.parse(result.stdout), { ok: true });
  await fs.access(path.join(deskRoots(root).questions, "done", "story.md.json"));
});

test("skip without --by fails", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  const result = await runDesk(["skip", "story.md"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "--by is required: who gave these answers");
});

test("questions prints pending ready sets, one set by doc, and fails for an unknown doc", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "a.md");
  await seedQuestions(root, "b.md", null);
  const all = await runDesk(["questions"], depsFor(root));
  assert.equal(all.code, 0);
  assert.deepEqual((JSON.parse(all.stdout) as { doc: string }[]).map((s) => s.doc), ["a.md"]);
  const one = await runDesk(["questions", "a.md"], depsFor(root));
  assert.equal((JSON.parse(one.stdout) as { doc: string }).doc, "a.md");
  const missing = await runDesk(["questions", "b.md"], depsFor(root));
  assert.equal(missing.code, 1);
  assert.equal(missing.stderr, "no questions waiting for b.md");
});

test("status lists pending question sets", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "a.md");
  const result = await runDesk(["status"], depsFor(root));
  const parsed = JSON.parse(result.stdout) as { questions: { doc: string }[] };
  assert.deepEqual(parsed.questions.map((s) => s.doc), ["a.md"]);
});

test("answer without --answers-file fails naming the missing option", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  const result = await runDesk(["answer", "story.md", "--by", "sansan"], depsFor(root));
  assert.equal(result.code, 1);
  assert.match(result.stderr, /--answers-file is required/);
});

test("answer on an already-done set fails with the already-written message", async () => {
  const root = await tempRoot();
  await seedQuestions(root, "story.md");
  assert.equal((await runDesk(["skip", "story.md", "--by", "sansan"], depsFor(root))).code, 0);
  const file = path.join(await tempRoot(), "answers.json");
  await fs.writeFile(file, JSON.stringify(["yes"]));
  const result = await runDesk(["answer", "story.md", "--answers-file", file, "--by", "sansan"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "already written without your view: story.md");
});

test("answer validates the document name before reading the answers file", async () => {
  const root = await tempRoot();
  let reads = 0;
  const result = await runDesk(
    ["answer", "../x.md", "--answers-file", "/nonexistent.json", "--by", "sansan"],
    depsFor(root, { readFile: async () => { reads++; return new Uint8Array(); } })
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /bad document name/);
  assert.equal(reads, 0);
});

test("questions rejects an unknown option", async () => {
  const root = await tempRoot();
  const result = await runDesk(["questions", "--foo"], depsFor(root));
  assert.equal(result.code, 1);
  assert.equal(result.stderr, "unknown option: --foo");
});
