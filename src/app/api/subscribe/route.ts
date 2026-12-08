import { NextResponse } from "next/server";
import { recordSubscriber } from "@/lib/subscribe/store";
import { readSubscribeBody } from "@/lib/subscribe/validate";
import { SUBSCRIBE_ENABLED } from "@/lib/site/publisher";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!SUBSCRIBE_ENABLED) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = readSubscribeBody(body);
  if ("error" in parsed) {
    // Honeypot hits look like success so a bot has nothing to adapt to.
    if (parsed.error === "bot") return NextResponse.json({ ok: true });
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const result = await recordSubscriber(parsed.email, parsed.source);
  if (result === "unavailable") {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
  // "duplicate" is deliberately indistinguishable from "ok": the response must
  // not reveal whether an address is already subscribed.
  return NextResponse.json({ ok: true });
}
