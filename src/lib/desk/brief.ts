import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export type BriefKind = "story" | "spotlight";
export type BriefVertical = "news" | "tech" | "sport" | "features";
export type BriefSource =
  | { type: "url"; value: string }
  | { type: "file"; value: string }
  | { type: "text"; value: string; label?: string };

export interface Brief {
  id: string;
  created_at: string;
  created_by: string;
  kind: BriefKind;
  vertical: BriefVertical | null;
  working_title: string | null;
  subject: string | null;
  context: string;
  position_by: string | null;
  sources: BriefSource[];
}

export interface BriefInput {
  kind: BriefKind;
  vertical?: BriefVertical;
  working_title?: string;
  subject?: string;
  context?: string;
  created_by?: string;
  position_by?: string | null;
  urls?: string[];
  texts?: { value: string; label?: string }[];
}

export interface UploadedFile {
  name: string;
  data: Uint8Array;
}

const VERTICALS: readonly BriefVertical[] = ["news", "tech", "sport", "features"];
const ACCEPTED_EXTENSIONS = [".pdf", ".txt", ".md", ".docx"];
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const FILE_NAME = /^[\w][\w .-]*$/;
const AUTHOR_REQUIRED = "created_by is required: who is filing this brief";
const POSITION_BY_INVALID = "position_by must be a name or null";
const POSITION_BY_AGENT = "position_by cannot be an agent: a position is the editor's own words or null";

export const isAgentName = (name: string): boolean => name.trim().toLowerCase().startsWith("agent:");

const trimmed = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text === "" ? undefined : text;
};

const oneLine = (value: unknown): string | undefined => trimmed(value)?.replace(/\s+/g, " ");

const isWebLink = (value: string): boolean => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

export function validateBriefInput(
  input: unknown,
  files: UploadedFile[]
): BriefInput | { error: string } {
  const raw = (input ?? {}) as Record<string, unknown>;
  const { kind, vertical } = raw;

  if (kind !== "story" && kind !== "spotlight") {
    return { error: "kind must be story or spotlight" };
  }
  if (vertical !== undefined && !VERTICALS.includes(vertical as BriefVertical)) {
    return { error: `unknown vertical: ${String(vertical)}` };
  }

  const subject = oneLine(raw.subject);
  if (kind === "spotlight" && !subject) return { error: "a spotlight needs the person's name" };

  const urls: string[] = [];
  for (const item of Array.isArray(raw.urls) ? raw.urls : []) {
    const url = trimmed(item);
    if (!url) continue;
    if (!isWebLink(url)) return { error: `not a web link: ${url}` };
    urls.push(url);
  }

  const texts: { value: string; label?: string }[] = [];
  for (const item of Array.isArray(raw.texts) ? raw.texts : []) {
    const entry = (item ?? {}) as { value?: unknown; label?: unknown };
    const value = trimmed(entry.value);
    if (!value) continue;
    const label = trimmed(entry.label);
    texts.push(label ? { value, label } : { value });
  }

  const seenNames = new Set<string>();
  for (const file of files) {
    if (!FILE_NAME.test(file.name)) return { error: `bad file name: ${file.name}` };
    if (!ACCEPTED_EXTENSIONS.includes(path.extname(file.name).toLowerCase())) {
      return {
        error: `unsupported file type: ${file.name} (accepted: ${ACCEPTED_EXTENSIONS.join(" ")})`,
      };
    }
    if (file.data.byteLength > MAX_FILE_BYTES) {
      return { error: `file too large: ${file.name} (limit 25 MB)` };
    }
    // Case-insensitive because the folder may live on a case-insensitive filesystem.
    const key = file.name.toLowerCase();
    if (seenNames.has(key)) return { error: `duplicate file name: ${file.name}` };
    seenNames.add(key);
  }

  const workingTitle = oneLine(raw.working_title);
  if (kind === "story" && !workingTitle && urls.length + texts.length + files.length === 0) {
    return { error: "a story with no link, file or pasted text needs a topic: say what the story is about" };
  }

  const result: BriefInput = { kind, urls, texts };
  if (vertical !== undefined) result.vertical = vertical as BriefVertical;
  if (workingTitle) result.working_title = workingTitle;
  if (subject) result.subject = subject;
  result.context = trimmed(raw.context) ?? "";
  const createdBy = trimmed(raw.created_by);
  if (!createdBy) return { error: AUTHOR_REQUIRED };
  result.created_by = createdBy;
  if (raw.position_by === null) result.position_by = null;
  else if (raw.position_by !== undefined) {
    const positionBy = trimmed(raw.position_by);
    if (!positionBy) return { error: POSITION_BY_INVALID };
    if (isAgentName(positionBy)) return { error: POSITION_BY_AGENT };
    result.position_by = positionBy;
  }
  return result;
}

const slugify = (text: string): string =>
  text
    .toLowerCase()
    .replace(/spotlight/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

export function briefId(title: string, now: Date, suffix: string): string {
  const day = now.toISOString().slice(0, 10);
  return `${day}-${slugify(title) || "brief"}-${suffix}`;
}

const firstHost = (urls: string[] | undefined): string | undefined => {
  const first = urls?.[0];
  return first ? new URL(first).hostname : undefined;
};

export async function createBrief(
  commissionsRoot: string,
  input: BriefInput,
  files: UploadedFile[],
  now: Date = new Date(),
  suffix: string = randomBytes(2).toString("hex")
): Promise<Brief> {
  const title = input.working_title ?? input.subject ?? firstHost(input.urls) ?? "brief";
  const id = briefId(title, now, suffix);
  const createdBy = input.created_by?.trim();
  if (!createdBy) throw new Error(AUTHOR_REQUIRED);
  if (typeof input.position_by === "string" && input.position_by.trim() === "") throw new Error(POSITION_BY_INVALID);
  if (typeof input.position_by === "string" && isAgentName(input.position_by)) throw new Error(POSITION_BY_AGENT);
  const context = input.context ?? "";

  const sources: BriefSource[] = [
    ...(input.urls ?? []).map((value): BriefSource => ({ type: "url", value })),
    ...files.map((file): BriefSource => ({ type: "file", value: `files/${file.name}` })),
    ...(input.texts ?? []).map(
      (text): BriefSource =>
        text.label ? { type: "text", value: text.value, label: text.label } : { type: "text", value: text.value }
    ),
  ];

  const brief: Brief = {
    id,
    created_at: now.toISOString(),
    created_by: createdBy,
    kind: input.kind,
    // Spotlights are people profiles; they always live under features.
    vertical: input.kind === "spotlight" ? "features" : (input.vertical ?? null),
    working_title: input.working_title ?? null,
    subject: input.subject ?? null,
    context,
    // Never inferred: a stance is only his when the caller says so explicitly.
    position_by: input.position_by ?? null,
    sources,
  };

  // Write in a hidden folder and rename so a reader never sees a half-written brief.
  const tmpDir = path.join(commissionsRoot, `.tmp-${id}`);
  try {
    await fs.mkdir(path.join(tmpDir, "files"), { recursive: true });
    for (const file of files) {
      await fs.writeFile(path.join(tmpDir, "files", file.name), file.data);
    }
    await fs.writeFile(path.join(tmpDir, "brief.json"), `${JSON.stringify(brief, null, 2)}\n`);

    const inbox = path.join(commissionsRoot, "inbox");
    await fs.mkdir(inbox, { recursive: true });
    await fs.rename(tmpDir, path.join(inbox, id));
  } catch (error) {
    await fs.rm(tmpDir, { recursive: true, force: true });
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`could not save brief ${id}: ${message}`);
  }
  return brief;
}
