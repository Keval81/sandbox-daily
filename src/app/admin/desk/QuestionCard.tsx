"use client";
import { useState } from "react";
import type { QuestionSet } from "@/lib/desk/questions";
import { timeLeft } from "@/lib/desk/questions-request";

const field =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-3 text-base text-slate-50 placeholder:text-slate-500";
const label = "mb-1 block text-sm text-slate-200";

type Action = "answer" | "skip";

const CONFIRMATION: Record<Action, string> = {
  answer: "Sent. This story will be written with your view.",
  skip: "OK. This story will be written without your view.",
};

const errorMessage = async (res: Response): Promise<string> => {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
};

export function QuestionCard({
  set,
  nowIso,
  onResolved,
}: {
  set: QuestionSet;
  nowIso: string;
  onResolved: (doc: string) => void;
}) {
  const questions = set.questions ?? [];
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Action | null>(null);
  // A 409 means the story was already resolved elsewhere: nothing left to send here.
  const [closed, setClosed] = useState(false);
  const allBlank = answers.every((a) => a.trim() === "");

  async function send(action: Action) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/admin/desk/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "answer" ? { doc: set.doc, action, answers } : { doc: set.doc, action }),
      });
      if (!res.ok) {
        setError(await errorMessage(res));
        if (res.status === 409) {
          setClosed(true);
          onResolved(set.doc);
        }
        return;
      }
      setDone(action);
      onResolved(set.doc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) {
    return (
      <li className="rounded-lg border border-slate-800 p-4 text-sm text-slate-300">
        {CONFIRMATION[done]}
      </li>
    );
  }

  return (
    <li className="space-y-4 rounded-lg border border-slate-800 p-4">
      <div className="min-w-0">
        <h3 className="break-words font-medium">{set.headline}</h3>
        <p className="mt-1 line-clamp-2 break-words text-sm text-slate-400">{set.summary}</p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-500">
          {timeLeft(set.deadline_at, new Date(nowIso))}
        </p>
      </div>

      {set.questions === null ? (
        <p className="text-sm text-slate-500">Questions are still being prepared.</p>
      ) : (
        questions.map((question, index) => {
          const id = `${set.doc}-q${index}`;
          return (
            <div key={id}>
              <label htmlFor={id} className={label}>
                {question}
              </label>
              <textarea
                id={id}
                rows={3}
                value={answers[index] ?? ""}
                disabled={closed}
                onChange={(e) =>
                  setAnswers((current) => current.map((a, i) => (i === index ? e.target.value : a)))
                }
                className={field}
              />
            </div>
          );
        })
      )}

      {error && (
        <p role="alert" className="break-words rounded-lg border border-red-500/50 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="grid gap-2">
        <button
          type="button"
          disabled={busy || closed || set.questions === null || allBlank}
          onClick={() => send("answer")}
          className="min-h-11 w-full rounded-lg bg-slate-100 px-4 text-base font-medium text-slate-950 disabled:opacity-40"
        >
          Send answers
        </button>
        <button
          type="button"
          disabled={busy || closed}
          onClick={() => send("skip")}
          className="min-h-11 w-full rounded-lg border border-slate-600 px-4 text-base text-slate-100 disabled:opacity-40"
        >
          Write without my view
        </button>
      </div>
    </li>
  );
}
