export type QuestionsRequest =
  | { doc: string; action: "answer"; answers: string[] }
  | { doc: string; action: "skip" }
  | { doc: string; action: "take"; text: string };

const show = (value: unknown): string => {
  const text = JSON.stringify(value);
  return text === undefined ? "undefined" : text;
};

export const parseQuestionsRequest = (body: unknown): QuestionsRequest | { error: string } => {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { error: `expected a JSON object with doc and action, received ${show(body)}` };
  }
  const { doc, action, answers, text } = body as Record<string, unknown>;
  if (typeof doc !== "string" || doc.trim() === "") {
    return { error: `expected doc to be a non-empty string, received ${show(doc)}` };
  }
  if (action === "skip") return { doc, action };
  if (action === "take") {
    if (typeof text !== "string") return { error: `expected text to be a string, received ${show(text)}` };
    return { doc, action, text };
  }
  if (action !== "answer") {
    return { error: `expected action to be "answer", "skip" or "take", received ${show(action)}` };
  }
  if (!Array.isArray(answers) || !answers.every((a) => typeof a === "string")) {
    return { error: `expected answers to be an array of strings, received ${show(answers)}` };
  }
  return { doc, action, answers: answers as string[] };
};

const CONFLICT_PREFIX = "already written without your view";

const CALLER_MISTAKES = [
  "no questions waiting for ",
  "questions for ",
  "take for ",
  "expected at most ",
  "bad document name",
  "answers for ",
  "answers must be the editor's own words",
];

export const statusForQuestionError = (message: string): 400 | 409 | 500 => {
  if (message.startsWith(CONFLICT_PREFIX)) return 409;
  return CALLER_MISTAKES.some((prefix) => message.startsWith(prefix)) ? 400 : 500;
};

const MINUTE_MS = 60_000;

export const timeLeft = (deadlineAt: string, now: Date): string => {
  const remaining = new Date(deadlineAt).getTime() - now.getTime();
  if (Number.isNaN(remaining)) return "deadline unknown";
  if (remaining <= 0) return "time is up";
  if (remaining < MINUTE_MS) return "under a minute left";
  const minutes = Math.floor(remaining / MINUTE_MS);
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m left`;
};
