// Builds the YouTube request body for a Sandbox Daily Short.
const TITLE_LIMIT = 100;

export function videoResource({ title, description, privacy = "private" }) {
  const clean = (title ?? "").trim();
  if (!clean) throw new Error("A title is required to upload to YouTube.");
  const tagged = /#shorts\b/i.test(clean) ? clean : `${clean} #shorts`;
  if (tagged.length > TITLE_LIMIT) throw new Error(`YouTube titles are limited to ${TITLE_LIMIT} characters; got ${tagged.length}: "${tagged}"`);
  if (!["private", "unlisted", "public"].includes(privacy)) throw new Error(`Unknown privacy "${privacy}"; expected private, unlisted or public.`);
  return {
    snippet: { title: tagged, description: (description ?? "").trim(), categoryId: "25" },
    // Keval's rule: no platform AI label on Sandbox Daily posts.
    status: { privacyStatus: privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: false },
  };
}
