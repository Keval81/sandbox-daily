import { NextResponse } from "next/server";
import { getLiveMarketQuotes, MARKETS_REVALIDATE_SECONDS } from "@/lib/markets/quotes";

export const dynamic = "force-dynamic";

/** Server-side so visitors never call the quote provider themselves; the CDN
 *  holds one answer a minute for all traffic. */
export async function GET() {
  const quotes = await getLiveMarketQuotes();
  return NextResponse.json(quotes, {
    headers: {
      "Cache-Control": `public, s-maxage=${MARKETS_REVALIDATE_SECONDS}, stale-while-revalidate=${MARKETS_REVALIDATE_SECONDS * 2}`,
    },
  });
}
