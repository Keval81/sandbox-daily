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
    ["brief", "--kind", "story", "--url", "https://example.com/a", "--context", "angle: why now"],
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
  const result = await runDesk(["brief", "--kind", "story", "--file", src], depsFor(root));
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
  const result = await runDesk(["brief", "--kind", "story", "--text-file", src], depsFor(root));
  assert.equal(result.code, 0);
  const brief = JSON.parse(result.stdout) as Brief;
  assert.deepEqual(brief.sources, [{ type: "text", value: "a pasted quote", label: "quote.md" }]);
});

test("--context-file reads the file as the context", async () => {
  const root = await tempRoot();
  const src = path.join(await tempRoot(), "ctx.txt");
  await fs.writeFile(src, "context from file");
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--context-file", src],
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

test("--position-by sets a named position owner", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "story", "--url", "https://example.com", "--position-by", "sansan"],
    depsFor(root)
  );
  assert.equal((JSON.parse(result.stdout) as Brief).position_by, "sansan");
});

test("spotlight flags map to subject, title and vertical", async () => {
  const root = await tempRoot();
  const result = await runDesk(
    ["brief", "--kind", "spotlight", "--subject", "Ada Lovelace", "--title", "Ada", "--vertical", "tech"],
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
  const result = await runDesk(["brief", "--kind", "story"], depsFor(root));
  const message = "a brief needs at least one link, file or pasted text";
  assert.equal(result.code, 1);
  assert.equal(result.stderr, message);
  assert.deepEqual(JSON.parse(result.stdout), { error: message });
});

test("an unreadable file returns code 1 with the error and never throws", async () => {
  const root = await tempRoot();
  const result = await runDesk(["brief", "--kind", "story", "--file", "/nope/missing.txt"], depsFor(root));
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
  assert.equal(result.stdout, '{"briefs":[],"questions":[]}');
});

test("status lists created briefs", async () => {
  const root = await tempRoot();
  const created = JSON.parse(
    (await runDesk(["brief", "--kind", "story", "--url", "https://example.com"], depsFor(root))).stdout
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
  const message = "unknown command: frobnicate (commands: brief, status, retry)";
  assert.equal(result.stderr, message);
  assert.deepEqual(JSON.parse(result.stdout), { error: message });
});

test("a missing pipeline folder is reported for every command", async () => {
  const missing = path.join(await tempRoot(), "gone");
  for (const argv of [["status"], ["retry", "x"], ["brief", "--kind", "story", "--url", "https://example.com"]]) {
    const result = await runDesk(argv, depsFor(missing));
    assert.equal(result.code, 1);
    assert.equal(result.stderr, `pipeline folder not found: ${missing}`);
  }
});
