export const RECORDING_CAP_MS = 5 * 60_000;

const MIN_RECORDING_LEAD_MS = 10 * 60_000;
const TOO_LATE_PREFIX = "already written without your view";
const SET_GONE_PREFIX = "no questions waiting for ";
const TOO_LATE_MESSAGE = "Too late: this story was written without your view";

export const canRecord = (deadlineAt: string, now: Date): boolean => {
  const deadline = Date.parse(deadlineAt);
  if (Number.isNaN(deadline)) return false;
  return deadline - now.getTime() >= MIN_RECORDING_LEAD_MS;
};

export const formatElapsed = (ms: number): string => {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const seconds = totalSeconds % 60;
  return `${Math.floor(totalSeconds / 60)}:${String(seconds).padStart(2, "0")}`;
};

export const isTooLate = (status: number, error: string): boolean =>
  (status === 409 && error.startsWith(TOO_LATE_PREFIX)) || error.startsWith(SET_GONE_PREFIX);

export const takeErrorMessage = (status: number, error: string): string =>
  isTooLate(status, error) ? TOO_LATE_MESSAGE : error;

export const hasUnsavedText = (take: string, lastTranscript: string | null): boolean =>
  take.trim() !== "" && take !== (lastTranscript ?? "");

export const mergeTranscript = (take: string, lastTranscript: string | null, transcript: string): string =>
  hasUnsavedText(take, lastTranscript) ? `${take.trimEnd()}\n\n${transcript}` : transcript;

export const networkErrorMessage = (): string =>
  "Couldn't reach the Mac. Your recording is saved, try again.";

export const httpErrorMessage = (status: number): string =>
  status >= 500
    ? `The server had a problem (${status}). Your recording is saved, try again.`
    : `The server refused that upload (${status}). Your recording is saved, try again.`;

export const sendNetworkErrorMessage = (): string =>
  "Couldn't reach the Mac. Your take is still here, try again.";

export const sendHttpErrorMessage = (status: number): string =>
  status >= 500
    ? `The server had a problem (${status}). Your take is still here, try again.`
    : `The server refused that request (${status}). Your take is still here, try again.`;
