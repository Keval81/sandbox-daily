import { type Source } from "./validate";

/** 2s. A signup is never worth hanging a request for. */
const TIMEOUT_MS = 2000;

export type SubscribeResult = "ok" | "duplicate" | "unavailable";

/**
 * Plain insert, same as the likes/views store: NOT
 * `Prefer: resolution=ignore-duplicates`, which turns the insert into an upsert
 * that RLS rejects (42501) on an INSERT-only grant. The unique constraint
 * raises 23505, which PostgREST reports as HTTP 409, and that means "already on
 * the list".
 */
export async function recordSubscriber(
  email: string,
  source: Source,
  fetchImpl: typeof fetch = fetch
): Promise<SubscribeResult> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return "unavailable";

  try {
    const res = await fetchImpl(`${url}/rest/v1/subscribers`, {
      method: "POST",
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ email, source }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.ok) return "ok";
    if (res.status === 409) return "duplicate";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}
