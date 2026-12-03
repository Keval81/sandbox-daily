import { notFound } from "next/navigation";
import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { listBriefs } from "@/lib/desk/briefs";
import { deskRoots } from "@/lib/desk/paths";
import { DeskClient } from "./DeskClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Desk - Sandbox Daily Admin",
  description: "Send commissioning briefs.",
};

const QUEUE_LIMIT = 15;

export default async function DeskPage() {
  if (!operatorSurfaceEnabled()) {
    notFound();
  }
  const briefs = await listBriefs(deskRoots().commissions);
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="mb-4 font-mono text-xs uppercase tracking-[0.18em] text-slate-200">Desk</h1>
      <DeskClient briefs={briefs.slice(0, QUEUE_LIMIT)} />
    </main>
  );
}
