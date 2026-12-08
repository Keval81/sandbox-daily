import { execFile } from "node:child_process";
import { copyFile, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { optimiseArticleImages } from "@/lib/images/optimise";
import { EVENTS_FILE } from "@/lib/radar/paths";

const run = promisify(execFile);

const DEFAULT_REPO = process.cwd();

/** Long enough for a cold push over a poor connection, short enough that an
 *  approval never hangs the operator's phone. */
const GIT_TIMEOUT_MS = 60_000;

export interface PublishResult {
  ok: boolean;
  /** Short sha, when a commit was actually created. */
  commit?: string;
  /** True when the article was already committed — approving twice is not an error. */
  alreadyPublished?: boolean;
  /** True when the first push was rejected and a rebase got it through. */
  rebased?: boolean;
  /** Published, but something the operator should know went wrong on the way. */
  warning?: string;
  error?: string;
}

/**
 * Exactly the files this article owns — never `git add -A`.
 *
 * The repo routinely carries unrelated work in progress (a refreshed radar
 * snapshot, half-finished components). Staging everything would publish that
 * alongside the story, from a button whose entire promise is "publish THIS".
 *
 * Image matching is `slug.ext` or `slug-inline-N.ext`, plus whatever the
 * article itself references. A prefix match would sweep in
 * `a-story-longer-slug.png`, which belongs to a different piece, and the
 * rejected `slug-<hash>.png` regenerations the image agent leaves on disk.
 */
export function stagedPathsFor(
  vertical: string,
  markdownFilename: string,
  slug: string,
  imageFilenames: string[],
  referenced: string[] = []
): string[] {
  const owned = new RegExp(`^${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(-inline-\\d+)?\\.[a-z0-9]+$`, "i");
  return [
    `src/content/${vertical}/${markdownFilename}`,
    ...imageFilenames
      .filter((name) => owned.test(name) || referenced.includes(name))
      .map((name) => `public/images/articles/${name}`),
  ];
}

/** Filenames under /images/articles/ that the article's frontmatter or body points at. */
export function referencedImages(markdown: string): string[] {
  const names = [...markdown.matchAll(/\/images\/articles\/([\w.-]+\.[a-z0-9]+)/gi)].map((m) => m[1]);
  return [...new Set(names)];
}

const RADAR_SNAPSHOT = "src/lib/radar/events.snapshot.json";

/**
 * Copies the live radar feed over the bundled snapshot and stages it.
 *
 * The deployed site can only read the committed snapshot, and hides the wire
 * once it is two days old. Refreshing it by hand was forgotten for six days in
 * December 2026 and the ticker vanished from the live homepage; every publish
 * already deploys, so the wire now rides along. Best-effort: a missing or
 * empty feed must never stop a story going out.
 */
async function stageFreshRadarSnapshot(repo: string, liveFeed: string): Promise<void> {
  try {
    const feed = JSON.parse(await readFile(liveFeed, "utf-8")) as { generated_at?: unknown; events?: unknown };
    const usable =
      typeof feed.generated_at === "string" &&
      Number.isFinite(Date.parse(feed.generated_at)) &&
      Array.isArray(feed.events) &&
      feed.events.length > 0;
    if (!usable) return;
    const snapshot = path.join(repo, RADAR_SNAPSHOT);
    await stat(snapshot);
    await copyFile(liveFeed, snapshot);
    await git(repo, ["add", "--", RADAR_SNAPSHOT]);
  } catch {
    return;
  }
}

/** Headline first, because `git log --oneline` is how this history gets read. */
export function commitMessage(title: string, vertical: string): string {
  const subject = title.replace(/\s+/g, " ").trim();
  return `content: publish '${subject}'\n\nApproved at /review on the operator server (${vertical}) and pushed straight to production.`;
}

/** Rejections a fetch + rebase can fix — as opposed to auth, DNS or permissions,
 *  where retrying is just a slower way to fail. */
export function needsRebaseRetry(stderr: string): boolean {
  return /\((?:fetch first|non-fast-forward)\)|remote contains work that you do not have/i.test(stderr);
}

const git = async (repo: string, args: string[]): Promise<{ stdout: string; stderr: string }> =>
  run("git", args, { cwd: repo, timeout: GIT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 });

const errText = (err: unknown): string => {
  const e = err as { stderr?: string; stdout?: string; message?: string };
  return (e.stderr || e.stdout || e.message || String(err)).trim();
};

/**
 * Commits an approved article and pushes it, so approval and publication are
 * the same action.
 *
 * Approving used to flip frontmatter and stop there — the story appeared on the
 * operator server while the live site stayed unchanged until someone remembered
 * to commit. The UI said "Approved — now live", which was not true.
 */
export async function publishArticle(
  vertical: string,
  markdownFilename: string,
  slug: string,
  title: string,
  /** Explicit rather than read from module scope, so the integration test can
   *  point the whole path at a throwaway repo with its own local remote. */
  repo: string = DEFAULT_REPO,
  liveRadarFeed: string = EVENTS_FILE
): Promise<PublishResult> {
  try {
    // A hero that fails to shrink still publishes at full size, and says so.
    const warning = await optimiseArticleImages(repo, vertical, markdownFilename).then(
      () => undefined,
      (err: unknown) => `images not shrunk: ${errText(err).split("\n").pop()}`
    );

    const images = await readdir(path.join(repo, "public/images/articles")).catch(() => [] as string[]);
    const markdown = await readFile(path.join(repo, "src/content", vertical, markdownFilename), "utf-8");
    const paths = stagedPathsFor(vertical, markdownFilename, slug, images, referencedImages(markdown));

    await git(repo, ["add", "--", ...paths]);

    // Nothing staged means the article and its images are already committed —
    // a re-approval, not a failure.
    const staged = await git(repo, ["diff", "--cached", "--name-only"]);
    if (staged.stdout.trim() === "") {
      return { ok: true, alreadyPublished: true };
    }

    await stageFreshRadarSnapshot(repo, liveRadarFeed);

    await git(repo, ["commit", "-m", commitMessage(title, vertical)]);
    const sha = (await git(repo, ["rev-parse", "--short", "HEAD"])).stdout.trim();

    let rebased = false;
    try {
      await git(repo, ["push", "origin", "HEAD:main"]);
    } catch (pushErr) {
      const stderr = errText(pushErr);
      if (!needsRebaseRetry(stderr)) {
        // Committed but not pushed: say so precisely. The work is safe locally
        // and one `git push` finishes it.
        return { ok: false, commit: sha, error: `committed ${sha}, push failed: ${stderr.split("\n").pop()}` };
      }
      await git(repo, ["fetch", "origin", "main"]);
      await git(repo, ["rebase", "origin/main"]);
      rebased = true;
      try {
        await git(repo, ["push", "origin", "HEAD:main"]);
      } catch (retryErr) {
        return {
          ok: false,
          commit: sha,
          rebased,
          error: `committed ${sha}, push failed after rebase: ${errText(retryErr).split("\n").pop()}`,
        };
      }
    }

    return { ok: true, commit: sha, rebased, ...(warning ? { warning } : {}) };
  } catch (err) {
    return { ok: false, error: errText(err).split("\n").pop() };
  }
}
