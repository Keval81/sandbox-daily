"use client";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { BriefSummary } from "@/lib/desk/briefs";
import type { QuestionSet } from "@/lib/desk/questions";
import { QuestionCard } from "./QuestionCard";

export type DeskTab = "brief" | "questions";

type Kind = "story" | "spotlight";

const SECTIONS = [
  { value: "", label: "auto" },
  { value: "news", label: "news" },
  { value: "tech", label: "tech" },
  { value: "sport", label: "sport" },
  { value: "features", label: "features" },
] as const;

const field =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-3 text-base text-slate-50 placeholder:text-slate-500";
const label = "mb-1 block font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400";

const stateLabel = (brief: BriefSummary): string => {
  if (brief.state === "errors") return `failed: ${brief.error ?? "unknown error"}`;
  return brief.state === "done" ? "researched" : "reading sources";
};

const errorMessage = async (res: Response): Promise<string> => {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
};

export function DeskClient({
  briefs,
  questionSets,
  nowIso,
  initialTab,
}: {
  briefs: BriefSummary[];
  questionSets: QuestionSet[];
  nowIso: string;
  initialTab: DeskTab;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<DeskTab>(initialTab);
  const [resolved, setResolved] = useState<string[]>([]);
  const waiting = questionSets.filter((set) => !resolved.includes(set.doc)).length;
  const formRef = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<Kind>("story");
  const [vertical, setVertical] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);

  function addFiles(chosen: FileList | null) {
    if (!chosen) return;
    const known = new Set(files.map((f) => f.name.toLowerCase()));
    const added: File[] = [];
    let skipped: string | null = null;
    for (const file of Array.from(chosen)) {
      const key = file.name.toLowerCase();
      if (known.has(key)) {
        skipped = file.name;
        continue;
      }
      known.add(key);
      added.push(file);
    }
    if (added.length > 0) setFiles((current) => [...current, ...added]);
    setError(skipped === null ? null : `already added: ${skipped}`);
    // Reset so choosing the same file again still fires onChange.
    if (fileInput.current) fileInput.current.value = "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      const data = new FormData(event.currentTarget);
      data.set("kind", kind);
      data.set("vertical", kind === "story" ? vertical : "");
      data.delete("files");
      for (const file of files) data.append("files", file);

      const res = await fetch("/admin/desk/brief", { method: "POST", body: data });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      formRef.current?.reset();
      setFiles([]);
      setVertical("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setSending(false);
    }
  }

  async function retry(id: string) {
    setRetrying(id);
    setError(null);
    try {
      const res = await fetch(`/admin/desk/brief?retry=${encodeURIComponent(id)}`, {
        method: "POST",
      });
      if (!res.ok) {
        setError(await errorMessage(res));
        return;
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Desk" className="grid grid-cols-2 gap-2">
        {(
          [
            { value: "brief", text: "New brief" },
            { value: "questions", text: waiting > 0 ? `Questions ${waiting}` : "Questions" },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={tab === option.value}
            onClick={() => setTab(option.value)}
            className={`min-h-11 rounded-full px-3 font-mono text-[11px] uppercase tracking-[0.14em] ${
              tab === option.value
                ? "bg-slate-100 text-slate-950"
                : "border border-slate-700 text-slate-400"
            }`}
          >
            {option.text}
          </button>
        ))}
      </div>

      {tab === "questions" ? (
        <section aria-label="Questions">
          {questionSets.length === 0 ? (
            <p className="text-sm text-slate-500">No questions waiting.</p>
          ) : (
            <ul className="space-y-4">
              {questionSets.map((set) => (
                <QuestionCard
                  key={set.doc}
                  set={set}
                  nowIso={nowIso}
                  onResolved={(doc) => setResolved((current) => [...current, doc])}
                />
              ))}
            </ul>
          )}
        </section>
      ) : (
    <div className="space-y-8">
      <form ref={formRef} onSubmit={submit} className="space-y-4">
        <div role="group" aria-label="Brief type" className="grid grid-cols-2 gap-2">
          {(["story", "spotlight"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => setKind(option)}
              className={`min-h-11 rounded-full px-3 font-mono text-[11px] uppercase tracking-[0.14em] ${
                kind === option
                  ? "bg-slate-100 text-slate-950"
                  : "border border-slate-700 text-slate-400"
              }`}
            >
              {option}
            </button>
          ))}
        </div>

        {kind === "spotlight" && (
          <div>
            <label htmlFor="subject" className={label}>
              Person
            </label>
            <input id="subject" name="subject" type="text" className={field} />
          </div>
        )}

        {kind === "story" && (
          <div>
            <label htmlFor="topic" className={label}>
              Topic (needed when there is no link)
            </label>
            <input id="topic" name="topic" type="text" className={field} />
          </div>
        )}

        <div>
          <label htmlFor="links" className={label}>
            Links, one per line
          </label>
          <textarea
            id="links"
            name="links"
            rows={3}
            autoCapitalize="none"
            autoCorrect="off"
            className={field}
          />
        </div>

        <div>
          <span className={label}>Files (PDF, TXT, MD, DOCX)</span>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept=".pdf,.txt,.md,.docx"
            onChange={(e) => addFiles(e.target.files)}
            className="hidden"
            tabIndex={-1}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="min-h-11 w-full rounded-lg border border-slate-700 px-4 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-200"
          >
            + Add file
          </button>
          {files.length > 0 && (
            <ul className="mt-2 space-y-1">
              {files.map((file, index) => (
                <li
                  key={`${file.name}-${index}`}
                  className="flex items-center justify-between gap-2 text-sm text-slate-300"
                >
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                    className="min-h-11 min-w-11 text-slate-400"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <label htmlFor="pasted" className={label}>
            Paste text (optional)
          </label>
          <textarea id="pasted" name="pasted" rows={4} className={field} />
        </div>

        <div>
          <label htmlFor="context" className={label}>
            Your context: what you think, what to dig into
          </label>
          <textarea id="context" name="context" rows={5} className={field} />
        </div>

        {kind === "story" && (
          <div role="group" aria-label="Section">
            <span className={label}>Section</span>
            <div className="flex flex-wrap gap-2">
              {SECTIONS.map((section) => (
                <button
                  key={section.label}
                  type="button"
                  aria-pressed={vertical === section.value}
                  onClick={() => setVertical(section.value)}
                  className={`min-h-11 rounded-full px-4 font-mono text-[11px] uppercase tracking-[0.14em] ${
                    vertical === section.value
                      ? "bg-slate-100 text-slate-950"
                      : "border border-slate-700 text-slate-400"
                  }`}
                >
                  {section.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-red-500/50 p-3 text-sm text-red-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={sending}
          className="min-h-11 w-full rounded-lg bg-slate-100 px-4 text-base font-medium text-slate-950 disabled:opacity-40"
        >
          {sending ? "Sending…" : "Send brief"}
        </button>
      </form>

      <section aria-label="In progress">
        <h2 className="mb-3 border-b border-slate-800 pb-2 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400">
          In progress
        </h2>
        {briefs.length === 0 ? (
          <p className="text-sm text-slate-500">No briefs yet.</p>
        ) : (
          <ul className="space-y-3">
            {briefs.map((brief) => (
              <li key={brief.id} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{brief.title}</p>
                  <p
                    className={`break-words text-sm ${
                      brief.state === "errors" ? "text-red-300" : "text-slate-400"
                    }`}
                  >
                    {stateLabel(brief)}
                  </p>
                </div>
                {brief.state === "errors" && (
                  <button
                    type="button"
                    disabled={retrying === brief.id}
                    onClick={() => retry(brief.id)}
                    className="min-h-11 shrink-0 rounded-lg border border-slate-600 px-4 text-sm text-slate-100 disabled:opacity-40"
                  >
                    Retry
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
      )}
    </div>
  );
}
