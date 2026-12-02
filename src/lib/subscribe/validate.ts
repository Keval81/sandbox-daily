export const SOURCES = ["home", "news", "tech", "sport", "features"] as const;
export type Source = (typeof SOURCES)[number];

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const isSource = (value: unknown): value is Source =>
  typeof value === "string" && (SOURCES as readonly string[]).includes(value);

/** Validated, not sanitised: a bad shape never reaches the database. `bot` is
 *  an error code the route answers with a fake success, so a scraper learns
 *  nothing from the honeypot. */
export function readSubscribeBody(
  body: unknown
): { email: string; source: Source } | { error: string } {
  const { email, source, website } = (body ?? {}) as {
    email?: unknown;
    source?: unknown;
    website?: unknown;
  };
  if (typeof website === "string" && website !== "") return { error: "bot" };

  const normalised = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (normalised.length < 6 || normalised.length > 254 || !EMAIL.test(normalised)) {
    return { error: "bad email" };
  }

  if (source === undefined) return { email: normalised, source: "home" };
  if (!isSource(source)) return { error: "bad source" };
  return { email: normalised, source };
}
