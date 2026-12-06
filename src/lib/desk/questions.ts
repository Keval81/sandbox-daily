import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface QuestionSet {
  doc: string;
  headline: string;
  summary: string;
  asked_at: string;
  deadline_at: string;
  questions: string[] | null;
  assessment: unknown | null;
  resolution?: "answered" | "skipped" | "timed-out" | "gate-skip";
  resolved_at?: string;
  resolved_by?: string;
}

interface QuestionRoots {
  questions: string;
  researchDocs: string;
}

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";

export const assertDocName = (doc: string): void => {
  if (doc === "" || doc.includes("/") || doc.includes("\\") || doc.includes("..") || doc.includes("\0")) {
    throw new Error(`bad document name: expected a file name like story.md, received ${JSON.stringify(doc)}`);
  }
};

const pendingPath = (questionsRoot: string, doc: string): string =>
  path.join(questionsRoot, "pending", `${doc}.json`);
const donePath = (questionsRoot: string, doc: string): string =>
  path.join(questionsRoot, "done", `${doc}.json`);

const describe = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? "an array" : typeof value;

const shapeProblem = (value: unknown): string | null => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return `expected a JSON object, received ${describe(value)}`;
  }
  const record = value as Record<string, unknown>;
  for (const key of ["doc", "headline", "asked_at", "deadline_at"]) {
    if (typeof record[key] !== "string") return `expected ${key} to be a string, received ${describe(record[key])}`;
  }
  const { questions } = record;
  if (questions !== null && !(Array.isArray(questions) && questions.every((q) => typeof q === "string"))) {
    return `expected questions to be null or an array of strings, received ${describe(questions)}`;
  }
  return null;
};

const readSet = async (file: string): Promise<QuestionSet | null> => {
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`could not read question file ${file}: ${message}`);
  }
  const problem = shapeProblem(parsed);
  if (problem !== null) throw new Error(`could not read question file ${file}: ${problem}`);
  return parsed as QuestionSet;
};

// Temp file in the destination folder, then rename, so a reader never sees half a file.
const writeJsonAtomic = async (file: string, value: unknown): Promise<void> => {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.tmp-${randomBytes(4).toString("hex")}-${path.basename(file)}`);
  try {
    await fs.writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`);
    await fs.rename(tmp, file);
  } catch (error) {
    await fs.rm(tmp, { force: true });
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`could not save ${file}: ${message}`);
  }
};

export async function getPendingQuestions(questionsRoot: string, doc: string): Promise<QuestionSet> {
  assertDocName(doc);
  const set = await readSet(pendingPath(questionsRoot, doc));
  if (set === null || set.questions === null) throw new Error(`no questions waiting for ${doc}`);
  return set;
}

interface PendingScan {
  sets: QuestionSet[];
  unreadable: string[];
}

// One bad file must not take down the whole desk: it is set aside and reported instead.
const scanPending = async (questionsRoot: string): Promise<PendingScan> => {
  const dir = path.join(questionsRoot, "pending");
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch (error) {
    if (isMissing(error)) return { sets: [], unreadable: [] };
    throw error;
  }
  const sets: QuestionSet[] = [];
  const unreadable: string[] = [];
  for (const name of names.filter((n) => n.endsWith(".json") && !n.startsWith(".")).sort()) {
    const file = path.join(dir, name);
    try {
      const set = await readSet(file);
      if (set !== null) sets.push(set);
    } catch {
      unreadable.push(file);
    }
  }
  return { sets, unreadable };
};

export async function listPendingQuestions(questionsRoot: string): Promise<QuestionSet[]> {
  const { sets } = await scanPending(questionsRoot);
  return sets
    .filter((set) => set.questions !== null)
    .sort((a, b) => Date.parse(a.deadline_at) - Date.parse(b.deadline_at));
}

export async function listUnreadableQuestions(questionsRoot: string): Promise<string[]> {
  return (await scanPending(questionsRoot)).unreadable;
}

const STALE_CLAIM_MS = 60_000;

const removePending = async (questionsRoot: string, doc: string): Promise<void> => {
  try {
    await fs.unlink(pendingPath(questionsRoot, doc));
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
};

// done/<doc>.json is the claim: whoever creates it first owns the outcome. The pipeline's
// timeout job must use this same exclusive create.
export async function claimResolution(questionsRoot: string, doc: string, record: QuestionSet): Promise<void> {
  assertDocName(doc);
  const target = donePath(questionsRoot, doc);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const tmp = path.join(path.dirname(target), `.tmp-${randomBytes(4).toString("hex")}-${path.basename(target)}`);
  try {
    await fs.writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`);
    await fs.link(tmp, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`already written without your view: ${doc}`);
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`could not save ${target}: ${message}`);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

const loadPending = async (roots: QuestionRoots, doc: string, now: Date): Promise<QuestionSet> => {
  assertDocName(doc);
  const set = await readSet(pendingPath(roots.questions, doc));
  const done = await readSet(donePath(roots.questions, doc));
  if (done !== null) {
    // An old claim next to a pending file is a crashed resolve; a fresh one may still be mid-flight.
    const resolvedAt = Date.parse(done.resolved_at ?? "");
    if (set !== null && now.getTime() - resolvedAt > STALE_CLAIM_MS) await removePending(roots.questions, doc);
    throw new Error(`already written without your view: ${doc}`);
  }
  if (set === null) throw new Error(`no questions waiting for ${doc}`);
  return set;
};

const resolve = async (
  roots: QuestionRoots,
  set: QuestionSet,
  resolution: "answered" | "skipped",
  by: string,
  now: Date,
  writeSidecar?: () => Promise<void>
): Promise<void> => {
  await claimResolution(roots.questions, set.doc, {
    ...set,
    resolution,
    resolved_at: now.toISOString(),
    resolved_by: by,
  });
  if (writeSidecar) {
    try {
      await writeSidecar();
    } catch (error) {
      await fs.rm(donePath(roots.questions, set.doc), { force: true });
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`answers for ${set.doc} were not saved, nothing was resolved: ${message}`);
    }
  }
  await removePending(roots.questions, set.doc);
};

const BY_REQUIRED = "by is required: who gave these answers";
const AGENT_ANSWERS = "answers must be the editor's own words: --by cannot be an agent";

export async function skipQuestions(roots: QuestionRoots, doc: string, rawBy: string, now: Date): Promise<void> {
  const by = rawBy.trim();
  if (by === "") throw new Error(BY_REQUIRED);
  const set = await loadPending(roots, doc, now);
  await resolve(roots, { ...set, doc }, "skipped", by, now);
}

export async function answerQuestions(
  roots: QuestionRoots,
  doc: string,
  answers: string[],
  rawBy: string,
  now: Date
): Promise<void> {
  const by = rawBy.trim();
  if (by === "") throw new Error(BY_REQUIRED);
  const set = await loadPending(roots, doc, now);
  if (set.questions === null) throw new Error(`questions for ${doc} are not ready yet`);
  if (answers.length > set.questions.length) {
    throw new Error(`expected at most ${set.questions.length} answers, received ${answers.length}`);
  }

  const pairs = set.questions
    .map((q, i) => ({ q, a: (answers[i] ?? "").trim() }))
    .filter((pair) => pair.a !== "");
  if (pairs.length === 0) return skipQuestions(roots, doc, by, now);
  // An agent may relay a skip, never answers: answers become the piece's position.
  if (by.toLowerCase().startsWith("agent:")) throw new Error(AGENT_ANSWERS);

  const sidecar = path.join(roots.researchDocs, `${doc.replace(/\.md$/, "")}.position.json`);
  await resolve(roots, { ...set, doc }, "answered", by, now, () =>
    writeJsonAtomic(sidecar, {
      by,
      origin: "questions",
      recorded_at: now.toISOString(),
      text: null,
      answers: pairs,
    })
  );
}

export async function sendTake(
  roots: QuestionRoots,
  doc: string,
  text: string,
  rawBy: string,
  now: Date
): Promise<void> {
  const by = rawBy.trim();
  if (by === "") throw new Error(BY_REQUIRED);
  const set = await loadPending(roots, doc, now);
  if (set.questions === null) throw new Error(`questions for ${doc} are not ready yet`);
  const take = text.trim();
  if (take === "") throw new Error(`take for ${doc} is empty`);
  if (by.toLowerCase().startsWith("agent:")) throw new Error(AGENT_ANSWERS);

  const sidecar = path.join(roots.researchDocs, `${doc.replace(/\.md$/, "")}.position.json`);
  await resolve(roots, { ...set, doc }, "answered", by, now, () =>
    writeJsonAtomic(sidecar, {
      by,
      origin: "questions",
      recorded_at: now.toISOString(),
      text: take,
      answers: null,
    })
  );
}
