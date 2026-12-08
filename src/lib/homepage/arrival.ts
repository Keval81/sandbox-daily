/** Article slugs whose art stays off the curtain: a full-screen flash of a
 *  divisive face is the wrong first impression, whatever the article says. */
export const ARRIVAL_SKIP: readonly string[] = [
  "hamas-wants-the-rulebook-enforced-read-that-twice",
  "the-magic-word-is-genuinely",
  "the-off-ramp-runs-through-beijing",
];

/** The illustrations the arrival curtain flicks through: newest first, no repeats. */
export const arrivalFrames = (
  articles: readonly { heroImage?: string }[],
  limit: number
): string[] => {
  const frames: string[] = [];
  for (const { heroImage } of articles) {
    if (!heroImage || frames.includes(heroImage)) continue;
    if (ARRIVAL_SKIP.some((slug) => heroImage.includes(slug))) continue;
    frames.push(heroImage);
    if (frames.length === limit) break;
  }
  return frames;
};
