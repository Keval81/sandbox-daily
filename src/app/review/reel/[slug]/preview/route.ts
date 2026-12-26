import path from "node:path";
import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { reelPreview } from "@/lib/social/reel-preview";

export const dynamic = "force-dynamic";

const REELS_QUEUE_ROOT = path.join(process.cwd(), ".social-queue", "reels");

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  if (!operatorSurfaceEnabled()) return new Response("Not found", { status: 404 });

  const { slug } = await params;
  const query = new URL(request.url).searchParams;
  return reelPreview(REELS_QUEUE_ROOT, {
    method: request.method,
    slug,
    version: query.get("v"),
    part: query.get("part"),
    range: request.headers.get("range"),
  });
}
