/** The illustrations the arrival curtain flicks through: newest first, no repeats. */
export const arrivalFrames = (
  articles: readonly { heroImage?: string }[],
  limit: number
): string[] => {
  const frames: string[] = [];
  for (const { heroImage } of articles) {
    if (!heroImage || frames.includes(heroImage)) continue;
    frames.push(heroImage);
    if (frames.length === limit) break;
  }
  return frames;
};
