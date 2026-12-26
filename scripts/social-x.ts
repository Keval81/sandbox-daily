import { readFile } from "node:fs/promises";
import path from "node:path";
import { text } from "node:stream/consumers";
import { claimReel, holdForAudit, unclaimReel, moveReel, reelBuildFailed, reelReady, requeueReel, restoreReel, setReelText, reofferReel, markReelPosted, claimPost, recordPost, markPostDone, markPostFailed, releasePost, addPostNote, POST_PLATFORMS, ReelRefused, type ReelBuild } from "../src/lib/social/reel-queue";
import { dueReels, dueXPosts, listReelQueue, listXQueue, markReel, markXPost, composeXPost, queuePublishedReel, queuePublishedStory, enqueueXPost, enqueueYouTubeStill } from "../src/lib/social/x-queue";
import { PUBLIC_SITE_URL } from "../src/lib/site/publisher";

/**
 * The X post queue, from the command line. Whatever does the posting (a
 * person, a scheduled job) works through this:
 *
 *   npm run social:x -- due                    posts ready to go, as JSON
 *   npm run social:x -- list                   everything, any state
 *   npm run social:x -- add <vertical> <slug>  queue a story that is already published
 *   npm run social:x -- posted <slug> <postId> record a post that went out
 *   npm run social:x -- failed <slug> <reason> record one that did not
 *
 * `npm run social:youtube -- <command>` is the same, against the YouTube still
 * queue (SD_QUEUE_KIND=youtube), where entries carry the story's `image`.
 *
 * `npm run social:reels -- <command>` is the reel job queue (SD_QUEUE_KIND=reels).
 * Entries carry the story's `title`, and `due` lists pending reels without a
 * composed `text`. The build job (ssnn-outputs/reel-agent, `npm run queue`) uses:
 *
 *   claim --pid <pid of the build run>   oldest pending reel with a live page becomes `building`;
 *                                        prints {"claimed": entry or null, "reason"}; one build at a time
 *   ready <slug> <result.json>           the build passed its checks (file holds reelDir, video,
 *                                        videoHash, cover, caption, credits, report, version)
 *   move <slug> <approved|rejected>      the answer to a `ready` reel
 *   requeue <slug> <wan|change>          a `ready` reel goes back to `pending` as the next version
 *   unclaim <slug>                       a claimed reel nothing was built for is `pending` again, no try counted
 *   audit-pending <slug>                 hold as `building` until its spend has been checked
 *   restore <slug> [--credits=N] [--wan-used] <problem>   a failed rebuild is `ready` again with the video it replaced
 *   set-text <slug> <caption|changeNote> stores the text read from stdin on a `ready` reel
 *   reoffer <slug> <version> <problem>    a `ready` reel whose answer was not applied is offered again as the next version
 *   mark-posted <slug> [--note]          a `ready`, `approved` or `post_failed` reel went out by hand; with --note the note is read from stdin
 *   post-claim --pid <pid>               the reel approved longest ago (or a failed post safe to retry) becomes `posting`;
 *                                        prints the entry or null; one post at a time
 *   post-record <slug> <facebook|instagram|youtube>   stores the {"id", "url"?} read from stdin; never overwritten
 *   post-done <slug>                     all three recorded, so `posted`
 *   post-release <slug>                  a claim nothing more was sent for goes back to what it was
 *   post-note <slug>                     keeps a note read from stdin, such as a cover that was not set
 *   post-failed <slug> [--retry]         `post_failed` with the reason read from stdin; --retry only if nothing was published
 *
 * A refusal under a queue rule exits 3, any other failure 1.
 *
 *   build-failed <slug> [--final] <reason>   first time back to `pending`, second time (or --final) `failed`; prints the new state
 *
 * `made <slug> <videoPath>` is the old builder's ending and is kept for old entries.
 */
const KIND = process.env.SD_QUEUE_KIND === "youtube" ? "youtube" : process.env.SD_QUEUE_KIND === "reels" ? "reels" : "x";
const QUEUE = process.env.SD_X_QUEUE ?? path.join(process.cwd(), ".social-queue", KIND);

const isLive = async (url: string): Promise<boolean> => {
  const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10_000) });
  return res.ok;
};

function pidFor(command: string): number {
  const pid = Number(process.argv[process.argv.indexOf("--pid") + 1]);
  if (!process.argv.includes("--pid") || !Number.isInteger(pid) || pid <= 0) {
    throw new Error(`${command} needs --pid <process id of the run> (got: ${process.argv.slice(3).join(" ") || "nothing"})`);
  }
  return pid;
}

async function postedFromStdin(): Promise<{ id: string; url?: string }> {
  const input = await text(process.stdin);
  try {
    return JSON.parse(input) as { id: string; url?: string };
  } catch {
    throw new Error(`post-record reads {"id", "url"?} on stdin (got: ${input.trim().slice(0, 100) || "nothing"})`);
  }
}

async function reels(command: string | undefined, slug: string | undefined, rest: string[]): Promise<void> {
  if (command === "due") {
    process.stdout.write(`${JSON.stringify(await dueReels(QUEUE, isLive), null, 2)}\n`);
    return;
  }
  if (command === "list") {
    process.stdout.write(`${JSON.stringify(await listReelQueue(QUEUE), null, 2)}\n`);
    return;
  }
  if (command === "add" && slug && rest[0]) {
    const result = await queuePublishedReel(path.join(process.cwd(), "src/content"), QUEUE, slug, rest[0], PUBLIC_SITE_URL);
    if (!result.queued) throw new Error(`not queued: ${result.reason}`);
    process.stdout.write(`queued ${slug}/${rest[0]}\n`);
    return;
  }
  if (command === "claim") {
    process.stdout.write(`${JSON.stringify(await claimReel(QUEUE, { isLive, pid: pidFor(command) }))}\n`);
    return;
  }
  if (command === "post-claim") {
    process.stdout.write(`${JSON.stringify(await claimPost(QUEUE, { pid: pidFor(command) }))}\n`);
    return;
  }
  const platform = POST_PLATFORMS.find((name) => name === rest[0]);
  if (command === "post-record" && slug && platform && rest.length === 1) {
    await recordPost(QUEUE, slug, platform, await postedFromStdin());
    return;
  }
  if (command === "post-release" && slug && rest.length === 0) {
    await releasePost(QUEUE, slug);
    return;
  }
  if (command === "post-note" && slug && rest.length === 0) {
    await addPostNote(QUEUE, slug, await text(process.stdin));
    return;
  }
  if (command === "post-done" && slug) {
    await markPostDone(QUEUE, slug);
    return;
  }
  if (command === "post-failed" && slug && (rest.length === 0 || (rest.length === 1 && rest[0] === "--retry"))) {
    await markPostFailed(QUEUE, slug, await text(process.stdin), rest[0] === "--retry");
    return;
  }
  if (command === "ready" && slug && rest[0]) {
    await reelReady(QUEUE, slug, JSON.parse(await readFile(rest[0], "utf-8")) as ReelBuild);
    return;
  }
  if (command === "build-failed" && slug && rest.length > 0) {
    const reason = rest.filter((arg) => arg !== "--final").join(" ");
    process.stdout.write(`${await reelBuildFailed(QUEUE, slug, reason, rest.includes("--final"))}\n`);
    return;
  }
  if (command === "unclaim" && slug) {
    await unclaimReel(QUEUE, slug);
    return;
  }
  if (command === "audit-pending" && slug) {
    await holdForAudit(QUEUE, slug);
    return;
  }
  const to = rest[0];
  if (command === "move" && slug && (to === "approved" || to === "rejected")) {
    await moveReel(QUEUE, slug, to);
    return;
  }
  if (command === "requeue" && slug && (to === "wan" || to === "change")) {
    await requeueReel(QUEUE, slug, to);
    return;
  }
  if (command === "set-text" && slug && (to === "caption" || to === "changeNote") && rest.length === 1) {
    await setReelText(QUEUE, slug, to, await text(process.stdin));
    return;
  }
  if (command === "restore" && slug && rest.length > 0) {
    const credits = rest.find((arg) => arg.startsWith("--credits="));
    const spent = { credits: credits ? Number(credits.slice("--credits=".length)) : undefined, wanUsed: rest.includes("--wan-used") };
    if (spent.credits !== undefined && !Number.isFinite(spent.credits)) throw new Error(`${credits} is not a number of credits`);
    const problem = rest.filter((arg) => arg !== credits && arg !== "--wan-used").join(" ");
    await restoreReel(QUEUE, slug, problem, new Date(), spent);
    return;
  }
  if (command === "reoffer" && slug && Number.isInteger(Number(rest[0])) && rest.length > 1) {
    await reofferReel(QUEUE, slug, Number(rest[0]), rest.slice(1).join(" "));
    return;
  }
  if (command === "mark-posted" && slug && (rest.length === 0 || (rest.length === 1 && to === "--note"))) {
    await markReelPosted(QUEUE, slug, to === "--note" ? await text(process.stdin) : undefined);
    return;
  }
  if (command === "made" && slug && rest[0]) {
    await markReel(QUEUE, slug, { status: "made", video: rest[0] });
    return;
  }
  if (command === "failed" && slug && rest.length > 0) {
    await markReel(QUEUE, slug, { status: "failed", error: rest.join(" ") });
    return;
  }
  throw new Error(`usage: social-reels due | list | add <vertical> <slug> | claim --pid <pid> | ready <slug> <result.json> | build-failed <slug> <reason> | move <slug> <approved|rejected> | requeue <slug> <wan|change> | restore <slug> <problem> | set-text <slug> <caption|changeNote> (text on stdin) | reoffer <slug> <version> <problem> | mark-posted <slug> [--note] (note on stdin) | post-claim --pid <pid> | post-record <slug> <facebook|instagram|youtube> (json on stdin) | post-done <slug> | post-release <slug> | post-note <slug> (note on stdin) | post-failed <slug> [--retry] (reason on stdin) | made <slug> <videoPath> | failed <slug> <reason> (got: ${process.argv.slice(2).join(" ") || "nothing"})`);
}

async function main(): Promise<void> {
  const [command, slug, ...rest] = process.argv.slice(2);
  if (KIND === "reels") return reels(command, slug, rest);
  if (command === "due") {
    const due = await dueXPosts(QUEUE, isLive);
    process.stdout.write(`${JSON.stringify(due.map((e) => ({ ...e, text: composeXPost(e.caption, e.url) })), null, 2)}\n`);
    return;
  }
  if (command === "list") {
    process.stdout.write(`${JSON.stringify(await listXQueue(QUEUE), null, 2)}\n`);
    return;
  }
  if (command === "add" && slug && rest[0]) {
    const enqueue = KIND === "youtube" ? enqueueYouTubeStill : enqueueXPost;
    const result = await queuePublishedStory(path.join(process.cwd(), "src/content"), QUEUE, slug, rest[0], PUBLIC_SITE_URL, enqueue);
    if (!result.queued) throw new Error(`not queued: ${result.reason}`);
    process.stdout.write(`queued ${slug}/${rest[0]}\n`);
    return;
  }
  if (command === "posted" && slug && rest[0]) {
    await markXPost(QUEUE, slug, { status: "posted", postId: rest[0] });
    return;
  }
  if (command === "failed" && slug && rest.length > 0) {
    await markXPost(QUEUE, slug, { status: "failed", error: rest.join(" ") });
    return;
  }
  throw new Error(`usage: social-x due | list | add <vertical> <slug> | posted <slug> <postId> | failed <slug> <reason> (got: ${process.argv.slice(2).join(" ") || "nothing"})`);
}

main().catch((err: unknown) => {
  process.stderr.write(`${(err as Error).message}\n`);
  process.exitCode = err instanceof ReelRefused ? 3 : 1;
});
