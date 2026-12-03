import fs from "node:fs/promises";
import path from "node:path";
import type { Brief, BriefKind } from "./brief";

export type BriefState = "inbox" | "done" | "errors";

export interface BriefSummary {
  id: string;
  state: BriefState;
  kind: BriefKind;
  title: string;
  created_at: string;
  error?: string;
  research_doc?: string;
}

const STATES: readonly BriefState[] = ["inbox", "done", "errors"];

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";

const readJson = async (file: string): Promise<Record<string, unknown> | null> => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as Record<string, unknown>;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (isMissing(error) || error instanceof SyntaxError || code === "EISDIR" || code === "EACCES") return null;
    throw error;
  }
};

const stringField = (data: Record<string, unknown> | null, key: string): string | undefined => {
  const value = data?.[key];
  return typeof value === "string" ? value : undefined;
};

const folderNames = async (dir: string): Promise<string[]> => {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => e.name);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
};

const summarise = async (
  commissionsRoot: string,
  state: BriefState,
  id: string
): Promise<BriefSummary | null> => {
  const folder = path.join(commissionsRoot, state, id);
  // One corrupt brief must not blank the whole queue, so it is skipped rather than thrown.
  const brief = (await readJson(path.join(folder, "brief.json"))) as Partial<Brief> | null;
  if (!brief || typeof brief.created_at !== "string" || (brief.kind !== "story" && brief.kind !== "spotlight")) {
    return null;
  }

  const summary: BriefSummary = {
    id,
    state,
    kind: brief.kind,
    title: brief.working_title ?? brief.subject ?? id,
    created_at: brief.created_at,
  };
  if (state === "errors") {
    const error = stringField(await readJson(path.join(folder, "error.json")), "message");
    if (error !== undefined) summary.error = error;
  }
  if (state === "done") {
    const doc = stringField(await readJson(path.join(folder, "result.json")), "research_doc");
    if (doc !== undefined) summary.research_doc = doc;
  }
  return summary;
};

export async function listBriefs(commissionsRoot: string): Promise<BriefSummary[]> {
  const found = await Promise.all(
    STATES.map(async (state) => {
      const ids = await folderNames(path.join(commissionsRoot, state));
      return Promise.all(ids.map((id) => summarise(commissionsRoot, state, id)));
    })
  );
  return found
    .flat()
    .filter((item): item is BriefSummary => item !== null)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function retryBrief(commissionsRoot: string, id: string): Promise<void> {
  if (id === "" || id === "." || id.includes("/") || id.includes("\\") || id.includes("..")) {
    throw new Error("bad brief id");
  }
  const failed = path.join(commissionsRoot, "errors", id);
  try {
    await fs.stat(failed);
  } catch (error) {
    if (isMissing(error)) throw new Error(`no failed brief with id ${id}`);
    throw error;
  }

  const waiting = path.join(commissionsRoot, "inbox", id);
  try {
    await fs.stat(waiting);
    throw new Error(`cannot retry ${id}: a brief with this id is already waiting`);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }

  await fs.mkdir(path.join(commissionsRoot, "inbox"), { recursive: true });
  await fs.rename(failed, waiting);
  await fs.rm(path.join(waiting, "error.json"), { force: true });
}
