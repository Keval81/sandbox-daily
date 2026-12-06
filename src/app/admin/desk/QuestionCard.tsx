"use client";
import { useEffect, useRef, useState } from "react";
import type { QuestionSet } from "@/lib/desk/questions";
import { timeLeft } from "@/lib/desk/questions-request";
import {
  RECORDING_CAP_MS,
  canRecord,
  formatElapsed,
  hasUnsavedText,
  httpErrorMessage,
  isTooLate,
  mergeTranscript,
  networkErrorMessage,
  sendHttpErrorMessage,
  sendNetworkErrorMessage,
  takeErrorMessage,
} from "@/lib/desk/take";

const field =
  "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-3 text-base text-slate-50 placeholder:text-slate-500";
const label = "mb-1 block text-sm text-slate-200";
const secondaryButton =
  "min-h-11 rounded-lg border border-slate-600 px-4 text-base text-slate-100 disabled:opacity-40";

type Action = "take" | "skip";
type Phase = "idle" | "starting" | "recording" | "transcribing";

const CONFIRMATION: Record<Action, string> = {
  take: "Sent. This story will be written with your view.",
  skip: "OK. This story will be written without your view.",
};

const MIME_TYPES = ["audio/mp4", "audio/webm"];
// Transcription runs ~0.8x the note's length, so the upload must outlive a full 5-minute note.
const TRANSCRIBE_TIMEOUT_MS = 7 * 60_000;

interface Failure {
  status: number;
  error: string | null;
}

const readFailure = async (res: Response): Promise<Failure> => {
  try {
    const body = (await res.json()) as { error?: string };
    return { status: res.status, error: body.error ?? null };
  } catch {
    return { status: res.status, error: null };
  }
};

const pickMimeType = (): string | null => {
  if (typeof MediaRecorder === "undefined") return null;
  return MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
};

const micUnavailableReason = (): string | null => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return "Recording isn't available on this page (it needs HTTPS and a microphone). Type your view below.";
  }
  if (pickMimeType() === null) {
    return "This browser can't record audio. Type your view below.";
  }
  return null;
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
  const [take, setTake] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState<string | null>(null);
  const [confirmingRerecord, setConfirmingRerecord] = useState(false);
  const [micReason, setMicReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Action | null>(null);
  // A 409 means the story was already resolved elsewhere: nothing left to send here.
  const [closed, setClosed] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const lastTranscriptRef = useRef<string | null>(null);

  const recordingAllowed = canRecord(set.deadline_at, new Date(nowIso));
  const unavailable =
    set.questions === null
      ? null
      : !recordingAllowed
        ? "Too close to the deadline to record and transcribe. Type your view below."
        : micReason;
  const busyAny = busy || phase !== "idle";

  useEffect(() => {
    unmountedRef.current = false;
    setMicReason(micUnavailableReason());
    return () => {
      unmountedRef.current = true;
      if (timerRef.current) clearInterval(timerRef.current);
      abortRef.current?.abort();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null;
        recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (blob === null) return;
    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  function releaseMic() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }

  async function transcribe(audio: Blob) {
    const controller = new AbortController();
    abortRef.current = controller;
    const timeout = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS);
    setPhase("transcribing");
    setError(null);
    try {
      const extension = audio.type.includes("mp4") ? "m4a" : "webm";
      const form = new FormData();
      form.append("doc", set.doc);
      form.append("audio", audio, `take.${extension}`);
      const res = await fetch("/admin/desk/questions/voice", {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) {
        const failure = await readFailure(res);
        setError(
          failure.error === null
            ? httpErrorMessage(failure.status)
            : takeErrorMessage(failure.status, failure.error),
        );
        if (failure.error !== null && isTooLate(failure.status, failure.error)) {
          setClosed(true);
          onResolved(set.doc);
        }
        return;
      }
      const body = (await res.json()) as { transcript?: string };
      const transcript = body.transcript ?? "";
      if (transcript.trim() === "") {
        setError("Nothing was heard in that recording. Try again or type your take.");
        return;
      }
      const previous = lastTranscriptRef.current;
      setTake((current) => mergeTranscript(current, previous, transcript));
      lastTranscriptRef.current = transcript;
      setLastTranscript(transcript);
    } catch {
      if (unmountedRef.current) return;
      setError(
        controller.signal.aborted
          ? "Transcription took too long. Your recording is on the card, try again."
          : networkErrorMessage(),
      );
    } finally {
      clearTimeout(timeout);
      if (!unmountedRef.current) setPhase("idle");
    }
  }

  async function startRecording(replacePrevious: boolean) {
    const mimeType = pickMimeType();
    if (mimeType === null || phase !== "idle") return;
    setError(null);
    setConfirmingRerecord(false);
    setPhase("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setPhase("idle");
      const denied = err instanceof DOMException && err.name === "NotAllowedError";
      if (denied) {
        setMicReason("Microphone access was refused. Allow it in Safari settings, or type your view below.");
      } else {
        setError(`Couldn't start the microphone: ${err instanceof Error ? err.message : "unknown error"}`);
      }
      return;
    }
    if (unmountedRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    streamRef.current = stream;
    const chunks: BlobPart[] = [];
    let failed = false;
    try {
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onerror = () => {
        failed = true;
        releaseMic();
        setPhase("idle");
        setError("Recording failed. Try again.");
      };
      recorder.onstop = () => {
        releaseMic();
        if (failed) return;
        const recorded = new Blob(chunks, { type: mimeType });
        if (recorded.size === 0) {
          setPhase("idle");
          setError("Nothing was recorded. Try again.");
          return;
        }
        setBlob(recorded);
        void transcribe(recorded);
      };
      recorderRef.current = recorder;
      recorder.start();
    } catch (err) {
      releaseMic();
      setPhase("idle");
      setError(`Couldn't start recording: ${err instanceof Error ? err.message : "unknown error"}`);
      return;
    }
    if (replacePrevious) {
      setBlob(null);
      setAudioUrl(null);
      setTake("");
      lastTranscriptRef.current = null;
      setLastTranscript(null);
    }
    const startedAt = Date.now();
    setElapsedMs(0);
    setPhase("recording");
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setElapsedMs(elapsed);
      if (elapsed >= RECORDING_CAP_MS) stopRecording();
    }, 250);
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }

  function reRecord() {
    if (hasUnsavedText(take, lastTranscript) && !confirmingRerecord) {
      setConfirmingRerecord(true);
      return;
    }
    void startRecording(true);
  }

  async function send(action: Action) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/admin/desk/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "take" ? { doc: set.doc, action, text: take } : { doc: set.doc, action }),
      });
      if (!res.ok) {
        const failure = await readFailure(res);
        setError(
          failure.error === null
            ? sendHttpErrorMessage(failure.status)
            : takeErrorMessage(failure.status, failure.error),
        );
        if (failure.status === 409 || (failure.error !== null && isTooLate(failure.status, failure.error))) {
          setClosed(true);
          onResolved(set.doc);
        }
        return;
      }
      setDone(action);
      onResolved(set.doc);
    } catch {
      setError(sendNetworkErrorMessage());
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

  const takeId = `${set.doc}-take`;
  const retryable = blob !== null && lastTranscript === null && phase === "idle" && error !== null;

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
        <div>
          <p className={label}>Things worth covering (optional):</p>
          <ul className="space-y-1 text-sm text-slate-300">
            {questions.map((question) => (
              <li key={question} className="break-words">
                · {question}
              </li>
            ))}
          </ul>
        </div>
      )}

      {set.questions !== null && (
        <div className="space-y-3">
          {unavailable ? (
            <p className="text-sm text-slate-400">{unavailable}</p>
          ) : phase === "recording" ? (
            <button
              type="button"
              onClick={stopRecording}
              className="min-h-11 w-full rounded-lg bg-red-600 px-4 text-base font-medium text-white"
            >
              ■ Stop {formatElapsed(elapsedMs)}
            </button>
          ) : (
            blob === null && (
              <button
                type="button"
                disabled={busyAny || closed}
                onClick={() => void startRecording(false)}
                className="min-h-11 w-full rounded-lg border border-slate-600 px-4 text-base text-slate-100 disabled:opacity-40"
              >
                ● Record
              </button>
            )
          )}

          {phase === "transcribing" && (
            <p role="status" className="animate-pulse text-sm text-slate-300">
              Transcribing…
            </p>
          )}

          <div>
            <label htmlFor={takeId} className={label}>
              Your take (edit if needed)
            </label>
            <textarea
              id={takeId}
              rows={6}
              value={take}
              disabled={closed || phase === "transcribing"}
              onChange={(e) => {
                setTake(e.target.value);
                setConfirmingRerecord(false);
              }}
              className={field}
            />
          </div>

          {audioUrl !== null && (
            <div className="space-y-2">
              <audio controls src={audioUrl} className="w-full" />
              <div className="flex flex-wrap gap-2">
                {retryable && (
                  <button
                    type="button"
                    disabled={busyAny || closed}
                    onClick={() => blob && void transcribe(blob)}
                    className={secondaryButton}
                  >
                    Try again
                  </button>
                )}
                {!unavailable && phase !== "recording" && (
                  <button
                    type="button"
                    disabled={busyAny || closed}
                    onClick={reRecord}
                    className={secondaryButton}
                  >
                    Re-record
                  </button>
                )}
              </div>
              {confirmingRerecord && (
                <p role="alert" className="text-sm text-amber-300">
                  The take box has text you typed or edited. Re-recording replaces it. Tap Re-record again to confirm.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="break-words rounded-lg border border-red-500/50 p-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <div className="grid gap-2">
        <button
          type="button"
          disabled={busyAny || closed || set.questions === null || take.trim() === ""}
          onClick={() => void send("take")}
          className="min-h-11 w-full rounded-lg bg-slate-100 px-4 text-base font-medium text-slate-950 disabled:opacity-40"
        >
          Send my take
        </button>
        <button
          type="button"
          disabled={busyAny || closed}
          onClick={() => void send("skip")}
          className="min-h-11 w-full rounded-lg border border-slate-600 px-4 text-base text-slate-100 disabled:opacity-40"
        >
          Write without my view
        </button>
      </div>
    </li>
  );
}
