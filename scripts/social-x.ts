import path from "node:path";
import { dueXPosts, listXQueue, markXPost, composeXPost } from "../src/lib/social/x-queue";

/**
 * The X post queue, from the command line. Whatever does the posting (a
 * person, a scheduled job) works through this:
 *
 *   npm run social:x -- due                    posts ready to go, as JSON
 *   npm run social:x -- list                   everything, any state
 *   npm run social:x -- posted <slug> <postId> record a post that went out
 *   npm run social:x -- failed <slug> <reason> record one that did not
 */
const QUEUE = process.env.SD_X_QUEUE ?? path.join(process.cwd(), ".social-queue", "x");

const isLive = async (url: string): Promise<boolean> => {
  const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(10_000) });
  return res.ok;
};

async function main(): Promise<void> {
  const [command, slug, ...rest] = process.argv.slice(2);
  if (command === "due") {
    const due = await dueXPosts(QUEUE, isLive);
    process.stdout.write(`${JSON.stringify(due.map((e) => ({ ...e, text: composeXPost(e.caption, e.url) })), null, 2)}\n`);
    return;
  }
  if (command === "list") {
    process.stdout.write(`${JSON.stringify(await listXQueue(QUEUE), null, 2)}\n`);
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
  throw new Error(`usage: social-x due | list | posted <slug> <postId> | failed <slug> <reason> (got: ${process.argv.slice(2).join(" ") || "nothing"})`);
}

main().catch((err: unknown) => {
  process.stderr.write(`${(err as Error).message}\n`);
  process.exitCode = 1;
});
