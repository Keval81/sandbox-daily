import fs from "node:fs/promises";
import path from "node:path";
import { createBrief, validateBriefInput, type UploadedFile } from "./brief";
import { listBriefs, retryBrief } from "./briefs";
import { deskRoots } from "./paths";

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

const COMMANDS = ["brief", "status", "retry"];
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

const parseBriefFlags = (args: string[]): BriefFlags => {
  const single = new Map<string, string>();
  const repeated = new Map<string, string[]>();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (!REPEATABLE.has(flag) && !SINGLE.has(flag)) throw new UsageError(`unknown option: ${flag}`);
    const value = args[i + 1];
    if (value === undefined || value.startsWith("--")) throw new UsageError(`missing value for ${flag}`);
    i++;
    if (REPEATABLE.has(flag)) repeated.set(flag, [...(repeated.get(flag) ?? []), value]);
    else {
      if (single.has(flag)) throw new UsageError(`option given twice: ${flag}`);
      single.set(flag, value);
    }
  }
  return { single, repeated };
};

const decode = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes);

const runBrief = async (args: string[], deps: DeskDeps): Promise<string> => {
  const { single, repeated } = parseBriefFlags(args);
  if (single.has("--context") && single.has("--context-file")) {
    throw new UsageError("use --context or --context-file, not both");
  }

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

  const input = {
    kind: single.get("--kind"),
    vertical: single.get("--vertical"),
    working_title: single.get("--title"),
    subject: single.get("--subject"),
    context,
    created_by: single.get("--by"),
    position_by: positionBy === "none" ? null : positionBy,
    urls: repeated.get("--url") ?? [],
    texts,
  };

  const validated = validateBriefInput(input, files);
  if ("error" in validated) throw new UsageError(validated.error);
  const brief = await createBrief(deskRoots(deps.outputsRoot).commissions, validated, files, deps.now());
  return JSON.stringify(brief);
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
  if (command === "status") return JSON.stringify({ briefs: await listBriefs(commissions), questions: [] });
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
