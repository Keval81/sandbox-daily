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

const assertDocName = (doc: string): void => {
  if (doc === "" || doc.includes("/") || doc.includes("\\") || doc.includes("..") || doc.includes("\0")) {
    throw new Error(`bad document name: expected a file name like story.md, received ${JSON.stringify(doc)}`);
  }
};

const pendingPath = (questionsRoot: string, doc: string): string =>
  path.join(questionsRoot, "pending", `${doc}.json`);
const donePath = (questionsRoot: string, doc: string): string =>
  path.join(questionsRoot, "done", `${doc}.json`);

const readSet = async (file: string): Promise<QuestionSet | null> => {
  let text: string;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  try {
    return JSON.parse(text) as QuestionSet;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`could not read question file ${file}: ${message}`);
  }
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

export async function listPendingQuestions(questionsRoot: string): Promise<QuestionSet[]> {
  const dir = path.join(questionsRoot, "pending");
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  const sets: QuestionSet[] = [];
  for (const name of names.filter((n) => n.endsWith(".json") && !n.startsWith("."))) {
    const set = await readSet(path.join(dir, name));
    if (set !== null && set.questions !== null) sets.push(set);
  }
  return sets.sort((a, b) => Date.parse(a.deadline_at) - Date.parse(b.deadline_at));
}

const loadPending = async (roots: QuestionRoots, doc: string): Promise<QuestionSet> => {
  assertDocName(doc);
  const set = await readSet(pendingPath(roots.questions, doc));
  if (set !== null) return set;
  if ((await readSet(donePath(roots.questions, doc))) !== null) {
    throw new Error(`already written without your view: ${doc}`);
  }
  throw new Error(`no questions waiting for ${doc}`);
};

const resolve = async (
  roots: QuestionRoots,
  set: QuestionSet,
  resolution: "answered" | "skipped",
  by: string,
  now: Date
): Promise<void> => {
  const resolved: QuestionSet = {
    ...set,
    resolution,
    resolved_at: now.toISOString(),
    resolved_by: by,
  };
  await writeJsonAtomic(donePath(roots.questions, set.doc), resolved);
  await fs.rm(pendingPath(roots.questions, set.doc), { force: true });
};

export async function skipQuestions(roots: QuestionRoots, doc: string, by: string, now: Date): Promise<void> {
  const set = await loadPending(roots, doc);
  await resolve(roots, { ...set, doc }, "skipped", by, now);
}

export async function answerQuestions(
  roots: QuestionRoots,
  doc: string,
  answers: string[],
  by: string,
  now: Date
): Promise<void> {
  const set = await loadPending(roots, doc);
  if (set.questions === null) throw new Error(`questions for ${doc} are not ready yet`);
  if (answers.length > set.questions.length) {
    throw new Error(`expected at most ${set.questions.length} answers, received ${answers.length}`);
  }

  const pairs = set.questions
    .map((q, i) => ({ q, a: (answers[i] ?? "").trim() }))
    .filter((pair) => pair.a !== "");
  if (pairs.length === 0) return skipQuestions(roots, doc, by, now);

  const sidecar = path.join(roots.researchDocs, `${doc.replace(/\.md$/, "")}.position.json`);
  await writeJsonAtomic(sidecar, {
    by,
    origin: "questions",
    recorded_at: now.toISOString(),
    text: null,
    answers: pairs,
  });
  await resolve(roots, { ...set, doc }, "answered", by, now);
}
