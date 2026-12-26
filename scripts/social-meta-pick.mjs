// Chooses the Sandbox Daily Page from the Pages a Meta token can see, and shapes captions per platform.
// assignedIg: Instagram accounts given to the system user directly, for when Instagram is in the portfolio but not linked to the Page.
export function pickPage(pages, assignedIg = []) {
  const matches = pages.filter((page) => /sandbox\s*daily/i.test(page.name ?? ""));
  const seen = pages.map((page) => page.name).join(", ") || "none";
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one Page named "Sandbox Daily", found ${matches.length}. Pages this token can see: ${seen}.`);
  }
  const [page] = matches;
  const instagram = page.instagram_business_account ?? assignedIg.find((account) => /^sandbox\.daily/i.test(account.username ?? ""));
  if (!instagram) {
    throw new Error(`No Sandbox Daily Instagram account is linked to the Page "${page.name}" or assigned to this system user.`);
  }
  const { id: igUserId, username: igUsername } = instagram;
  return { pageId: page.id, pageName: page.name, igUserId, igUsername };
}

// Instagram captions have no clickable links, so the story link line is followed by "Link in bio."
export const instagramCaption = (caption) => caption.replace(/^(Full story:.*)$/m, "$1\nLink in bio.");

// Instagram's upload server sometimes rejects a good file and takes it on the next try. Only an error that says
// `ambiguous: false` is tried again; anything else may already be public.
/**
 * @template T
 * @param {() => Promise<T>} run
 * @param {{ attempts?: number, waitMs?: number, sleep?: (ms: number) => Promise<unknown>, onRetry?: (error: Error, attempt: number) => void }} [options]
 * @returns {Promise<T>}
 */
export async function retryUnlessAmbiguous(run, { attempts = 3, waitMs = 20_000, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), onRetry = () => {} } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (error.ambiguous !== false) throw error;
      if (attempt >= attempts) {
        error.message = `${error.message} (after ${attempts} attempts)`;
        throw error;
      }
      onRetry(error, attempt);
      await sleep(waitMs);
    }
  }
}

// The reel job reads these. `<name> not-published` is its only licence to try again, so it is written only
// when the error says outright that nothing can have gone out.
export const failedLines = (name, error) =>
  `${name} FAILED ${error.message.replace(/\s*\n\s*/g, " ")}${error.ambiguous === false ? "" : " (may have posted: check the account before retrying)"}\n${error.ambiguous === false ? `${name} not-published\n` : ""}`;
