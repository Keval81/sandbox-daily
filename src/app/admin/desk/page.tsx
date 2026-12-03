import { notFound } from "next/navigation";
import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { listBriefs } from "@/lib/desk/briefs";
import { deskRoots } from "@/lib/desk/paths";
import { listPendingQuestions } from "@/lib/desk/questions";
import { DeskClient } from "./DeskClient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Desk - Sandbox Daily Admin",
  description: "Send commissioning briefs.",
};

const QUEUE_LIMIT = 15;

export default async function DeskPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  if (!operatorSurfaceEnabled()) {
    notFound();
  }
  const roots = deskRoots();
  const [briefs, questionSets, { tab }] = await Promise.all([
    listBriefs(roots.commissions),
    listPendingQuestions(roots.questions),
    searchParams,
  ]);
  return (
    <main className="mx-auto max-w-xl p-4">
      <h1 className="mb-4 font-mono text-xs uppercase tracking-[0.18em] text-slate-200">Desk</h1>
      <DeskClient
        briefs={briefs.slice(0, QUEUE_LIMIT)}
        questionSets={questionSets}
        nowIso={new Date().toISOString()}
        initialTab={tab === "questions" ? "questions" : "brief"}
      />
    </main>
  );
}
