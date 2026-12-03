import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { createBrief, validateBriefInput } from "@/lib/desk/brief";
import { retryBrief } from "@/lib/desk/briefs";
import { briefFromForm } from "@/lib/desk/form";
import { deskRoots } from "@/lib/desk/paths";

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const isClientError = (message: string): boolean =>
  message === "bad brief id" ||
  message.startsWith("no failed brief with id ") ||
  message.startsWith("cannot retry ");

export async function POST(request: Request): Promise<Response> {
  if (!operatorSurfaceEnabled()) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  const { commissions } = deskRoots();
  const retryId = new URL(request.url).searchParams.get("retry");

  try {
    if (retryId !== null) {
      await retryBrief(commissions, retryId);
      return Response.json({ ok: true, id: retryId });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch (error) {
      return Response.json({ error: `could not read the form: ${messageOf(error)}` }, { status: 400 });
    }
    const { input, files } = await briefFromForm(form);
    const valid = validateBriefInput(input, files);
    if ("error" in valid) return Response.json({ error: valid.error }, { status: 400 });

    const brief = await createBrief(commissions, valid, files);
    return Response.json({ ok: true, id: brief.id });
  } catch (error) {
    const message = messageOf(error);
    return Response.json({ error: message }, { status: isClientError(message) ? 400 : 500 });
  }
}
