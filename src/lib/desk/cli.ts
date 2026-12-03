import fs from "node:fs/promises";
import path from "node:path";
import { createBrief, validateBriefInput, type UploadedFile } from "./brief";
import { listBriefs, retryBrief } from "./briefs";
import { deskRoots } from "./paths";
import {
  answerQuestions,
  assertDocName,
  getPendingQuestions,
  listPendingQuestions,
  listUnreadableQuestions,
  skipQuestions,
} from "./questions";

export interface DeskDeps {
  outputsRoot: string;
  readFile: (p: string) => Promise<Uint8Array>;
  now: () => Date;
}

export interface DeskResult {
  code: number;
  stdout: string;
  stderr: string;
}

const COMMANDS = ["brief", "status", "retry", "questions", "answer", "skip"];
const REPEATABLE = new Set(["--url", "--file", "--text-file"]);
const SINGLE = new Set([
  "--kind",
  "--context",
  "--context-file",
  "--vertical",
  "--title",
  "--subject",
  "--by",
  "--position-by",
]);

class UsageError extends Error {}

interface BriefFlags {
  single: Map<string, string>;
  repeated: Map<string, string[]>;
}

const parseFlags = (args: string[], single: ReadonlySet<string>, repeatable: ReadonlySet<string>): BriefFlags => {
  const singles = new Map<string, string>();
  const repeated = new Map<string, string[]>();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (!repeatable.has(flag) && !single.has(flag)) throw new UsageError(`unknown option: ${flag}`);
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new UsageError(`missing value for ${flag}`);
    i++;
    if (repeatable.has(flag)) repeated.set(flag, [...(repeated.get(flag) ?? []), value]);
    else {
      if (singles.has(flag)) throw new UsageError(`option given twice: ${flag}`);
      singles.set(flag, value);
    }
  }
  return { single: singles, repeated };
};

const parseBriefFlags = (args: string[]): BriefFlags => parseFlags(args, SINGLE, REPEATABLE);

const decode = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes);

const runBrief = async (args: string[], deps: DeskDeps): Promise<string> => {
  const { single, repeated } = parseBriefFlags(args);
  if (single.has("--context") && single.has("--context-file")) {
    throw new UsageError("use --context or --context-file, not both");
  }
  const by = single.get("--by")?.trim();
  if (!by) throw new UsageError("--by is required: who is filing this brief (sansan, or agent:<name>)");

  const files: UploadedFile[] = [];
  for (const file of repeated.get("--file") ?? []) {
    files.push({ name: path.basename(file), data: await deps.readFile(file) });
  }
  const texts: { value: string; label?: string }[] = [];
  for (const file of repeated.get("--text-file") ?? []) {
    texts.push({ value: decode(await deps.readFile(file)), label: path.basename(file) });
  }
  const contextFile = single.get("--context-file");
  const context = contextFile !== undefined ? decode(await deps.readFile(contextFile)) : single.get("--context");
  const positionBy = single.get("--position-by");
  // Context with no owner would be stored and then used by nothing.
  if ((context ?? "").trim() !== "" && positionBy === undefined) {
    throw new UsageError(
      '--position-by is required when a brief has context: name whose words they are, or "none" if they are only instructions'
    );
  }

  const input = {
    kind: single.get("--kind"),
    vertical: single.get("--vertical"),
    working_title: single.get("--title"),
    subject: single.get("--subject"),
    context,
    created_by: by,
    position_by: positionBy === undefined || positionBy === "none" ? null : positionBy,
    urls: repeated.get("--url") ?? [],
    texts,
  };

  const validated = validateBriefInput(input, files);
  if ("error" in validated) throw new UsageError(validated.error);
  const brief = await createBrief(deskRoots(deps.outputsRoot).commissions, validated, files, deps.now());
  return JSON.stringify(brief);
};

const BY_REQUIRED = "--by is required: who gave these answers";

const parseAnswers = (text: string, file: string): string[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new UsageError(`answers file must be a JSON array of strings: ${file} is not valid JSON (${message})`);
  }
  if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
    throw new UsageError(
      `answers file must be a JSON array of strings: ${file} held ${Array.isArray(parsed) ? "a non-string item" : typeof parsed}`
    );
  }
  return parsed as string[];
};

const runQuestionCommand = async (command: string, rest: string[], deps: DeskDeps): Promise<string> => {
  const roots = deskRoots(deps.outputsRoot);
  const [doc, ...flags] = rest;
  const hasDoc = doc !== undefined && !doc.startsWith("--");
  if (command === "questions" && doc !== undefined && doc.startsWith("--")) {
    throw new UsageError(`unknown option: ${doc}`);
  }
  if (hasDoc) assertDocName(doc);

  if (command === "questions") {
    if (rest.length > 1) throw new UsageError(`questions takes at most one document, received ${rest.length} arguments`);
    return JSON.stringify(hasDoc ? await getPendingQuestions(roots.questions, doc) : await listPendingQuestions(roots.questions));
  }

  if (!hasDoc) throw new UsageError(`${command} needs a document name`);
  const allowed = command === "answer" ? new Set(["--answers-file", "--by"]) : new Set(["--by"]);
  const { single } = parseFlags(flags, allowed, new Set());
  const by = single.get("--by")?.trim();
  if (!by) throw new UsageError(BY_REQUIRED);

  if (command === "skip") {
    await skipQuestions(roots, doc, by, deps.now());
    return JSON.stringify({ ok: true });
  }
  const answersFile = single.get("--answers-file");
  if (answersFile === undefined) throw new UsageError("--answers-file is required: a JSON array of answers");
  const answers = parseAnswers(decode(await deps.readFile(answersFile)), answersFile);
  await answerQuestions(roots, doc, answers, by, deps.now());
  return JSON.stringify({ ok: true });
};

const dispatch = async (argv: string[], deps: DeskDeps): Promise<string> => {
  const [command, ...rest] = argv;
  if (command === undefined || !COMMANDS.includes(command)) {
    throw new UsageError(`unknown command: ${command ?? ""} (commands: ${COMMANDS.join(", ")})`);
  }

  try {
    await fs.stat(deps.outputsRoot);
  } catch {
    throw new UsageError(`pipeline folder not found: ${deps.outputsRoot}`);
  }

  const commissions = deskRoots(deps.outputsRoot).commissions;
  if (command === "questions" || command === "answer" || command === "skip") {
    return runQuestionCommand(command, rest, deps);
  }
  if (command === "status") {
    const questionsRoot = deskRoots(deps.outputsRoot).questions;
    const questions = await listPendingQuestions(questionsRoot);
    const unreadable = await listUnreadableQuestions(questionsRoot);
    return JSON.stringify({ briefs: await listBriefs(commissions), questions, unreadable_questions: unreadable });
  }
  if (command === "retry") {
    const id = rest[0];
    if (id === undefined) throw new UsageError("retry needs a brief id");
    await retryBrief(commissions, id);
    return JSON.stringify({ ok: true, id });
  }
  return runBrief(rest, deps);
};

export async function runDesk(argv: string[], deps: DeskDeps): Promise<DeskResult> {
  try {
    return { code: 0, stdout: await dispatch(argv, deps), stderr: "" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { code: 1, stdout: JSON.stringify({ error: message }), stderr: message };
  }
}
