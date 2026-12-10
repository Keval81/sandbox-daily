import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { publishArticle, referencedImages } from "@/lib/review/publish";
import { approveArticle, withApprovalLock, normaliseApprovalFields, readHeroImage } from "@/lib/review/approve";
import { enqueueReel, enqueueXPost, enqueueYouTubeStill, type EnqueueResult } from "@/lib/social/x-queue";
import { PUBLIC_SITE_URL } from "@/lib/site/publisher";

const VALID_VERTICALS = ["news", "sport", "tech", "features"] as const;
type Vertical = (typeof VALID_VERTICALS)[number];

const VALID_ACTIONS = ["approve", "reject"] as const;
type Action = (typeof VALID_ACTIONS)[number];

interface ReviewRequest {
  vertical: Vertical;
  slug: string;
  action: Action;
  fields?: {
    title?: string;
    standfirst?: string;
    social_post?: string;
    homepage_lead?: boolean;
    post_to_x?: boolean;
    create_reel?: boolean;
  };
}

const CONTENT_ROOT = path.join(process.cwd(), "src/content");
const PUBLIC_IMAGES_ROOT = path.join(process.cwd(), "public/images/articles");
const DISCARD_ROOT = path.join(process.cwd(), ".review-discarded");
/** Untracked: posts waiting for, or already sent to, X. See scripts/social-x.ts. */
const X_QUEUE_ROOT = path.join(process.cwd(), ".social-queue", "x");
const YOUTUBE_QUEUE_ROOT = path.join(process.cwd(), ".social-queue", "youtube");
const REELS_QUEUE_ROOT = path.join(process.cwd(), ".social-queue", "reels");

/**
 * Dev-only endpoint that approves or rejects a pending article.
 *
 * - Approve: flips frontmatter `status: pending` → `published` in place. The
 *   piece immediately shows on its vertical's listing.
 * - Reject: moves the markdown file plus all images that match the article's
 *   slug into `.review-discarded/{timestamp}-{slug}/` so they can be recovered.
 *
 * In production we 403 the endpoint entirely — approvals must happen from
 * local dev where physical access gates the action.
 */
export async function POST(request: Request) {
  if (!operatorSurfaceEnabled()) {
    return NextResponse.json(
      { ok: false, error: "Not available in production" },
      { status: 403 }
    );
  }

  let body: ReviewRequest;
  try {
    body = (await request.json()) as ReviewRequest;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const { vertical, slug, action } = body ?? {};
  if (!vertical || !VALID_VERTICALS.includes(vertical)) {
    return NextResponse.json(
      { ok: false, error: `Invalid vertical: ${vertical}` },
      { status: 400 }
    );
  }
  if (!slug || typeof slug !== "string" || !/^[a-z0-9-]+$/i.test(slug)) {
    return NextResponse.json(
      { ok: false, error: `Invalid slug: ${slug}` },
      { status: 400 }
    );
  }
  if (!action || !VALID_ACTIONS.includes(action)) {
    return NextResponse.json(
      { ok: false, error: `Invalid action: ${action}` },
      { status: 400 }
    );
  }

  const articlePath = await findArticleFile(vertical, slug);
  if (!articlePath) {
    return NextResponse.json(
      { ok: false, error: `Article not found for ${vertical}/${slug}` },
      { status: 404 }
    );
  }

  if (action === "approve") {
    // Locked per article: publishing takes seconds, and a second tap that lands
    // mid-push would otherwise read the pre-approval file and commit again.
    const fields = normaliseApprovalFields(body.fields);
    const { published, x, youtube, reel } = await withApprovalLock(`${vertical}/${slug}`, async () => {
      const { title, socialPost } = await approveArticle(articlePath, fields);

      // Approval IS publication. Flipping frontmatter only changed this machine;
      // the live site builds from git, so a story stayed invisible to readers
      // until someone remembered to commit — while the UI said "now live".
      const published = await publishArticle(vertical, path.basename(articlePath), slug, title ?? slug);

      // Only queued once the story is really on its way out: a post for a
      // story that failed to push would sit pending against a 404 forever.
      const post = { vertical, slug, caption: socialPost ?? "", siteUrl: PUBLIC_SITE_URL };
      const ticked = fields?.post_to_x && published.ok;
      const x: EnqueueResult | undefined = ticked ? await enqueueXPost(X_QUEUE_ROOT, post) : undefined;
      const youtube: EnqueueResult | undefined = ticked
        ? await enqueueYouTubeStill(YOUTUBE_QUEUE_ROOT, { ...post, image: await readHeroImage(articlePath) })
        : undefined;
      const reel: EnqueueResult | undefined =
        fields?.create_reel && published.ok
          ? await enqueueReel(REELS_QUEUE_ROOT, { vertical, slug, title: title ?? slug, siteUrl: PUBLIC_SITE_URL })
          : undefined;
      return { published, x, youtube, reel };
    });

    return NextResponse.json({
      ok: true,
      action: "approved",
      // Reported separately: the approval succeeded even when the push did not,
      // and the operator needs to know which of those happened.
      published,
      // Present only when Post to X was ticked: queued, or why it was not.
      x,
      // Same rule for the YouTube still, which also needs the story's illustration.
      youtube,
      // Present only when Create reel was ticked; independent of Post to X.
      reel,
    });
  }

  await rejectArticle(articlePath, slug);
  return NextResponse.json({ ok: true, action: "rejected" });
}

async function findArticleFile(
  vertical: Vertical,
  slug: string
): Promise<string | null> {
  const dir = path.join(CONTENT_ROOT, vertical);
  let entries: string[];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.endsWith(".md")) continue;
    const filePath = path.join(dir, entry);
    const raw = await fs.readFile(filePath, "utf-8");
    const { data } = matter(raw);
    if (data.slug === slug || entry.replace(/\.md$/, "") === slug) {
      return filePath;
    }
  }
  return null;
}

async function rejectArticle(
  articlePath: string,
  slug: string
): Promise<void> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const discardDir = path.join(DISCARD_ROOT, `${stamp}-${slug}`);
  await fs.mkdir(discardDir, { recursive: true });

  // Read before the move: hashed heroes (`{slug}-{hash}.png`) are only
  // identifiable through the article's own references.
  const referenced = referencedImages(await fs.readFile(articlePath, "utf-8")).map((name) => name.toLowerCase());

  // Move the markdown file.
  const articleDest = path.join(discardDir, path.basename(articlePath));
  await fs.rename(articlePath, articleDest);

  // Move every image whose name starts with the slug. Both hero (`{slug}.png`)
  // and inline images (`{slug}-inline-1.png`, etc.) share that prefix.
  let images: string[] = [];
  try {
    images = await fs.readdir(PUBLIC_IMAGES_ROOT);
  } catch {
    images = [];
  }
  const slugPrefix = slug.toLowerCase();
  for (const file of images) {
    const stem = file.replace(/\.(png|jpe?g|webp)$/i, "").toLowerCase();
    if (stem === slugPrefix || stem.startsWith(`${slugPrefix}-inline-`) || referenced.includes(file.toLowerCase())) {
      const src = path.join(PUBLIC_IMAGES_ROOT, file);
      const dst = path.join(discardDir, file);
      try {
        await fs.rename(src, dst);
      } catch {
        // If a single image rename fails (e.g. permissions), keep going —
        // we'd rather discard most of it than block the whole reject.
      }
    }
  }
}
