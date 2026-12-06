import { operatorSurfaceEnabled } from "@/lib/admin/surface";
import { deskRoots } from "@/lib/desk/paths";
import { answerQuestions, sendTake, skipQuestions } from "@/lib/desk/questions";
import { parseQuestionsRequest, statusForQuestionError } from "@/lib/desk/questions-request";

const OPERATOR = "sansan";

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export async function POST(request: Request): Promise<Response> {
  if (!operatorSurfaceEnabled()) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch (error) {
    return Response.json({ error: `could not read the JSON body: ${messageOf(error)}` }, { status: 400 });
  }
  const parsed = parseQuestionsRequest(body);
  if ("error" in parsed) return Response.json({ error: parsed.error }, { status: 400 });

  const roots = deskRoots();
  const now = new Date();
  try {
    if (parsed.action === "answer") {
      await answerQuestions(roots, parsed.doc, parsed.answers, OPERATOR, now);
    } else if (parsed.action === "take") {
      await sendTake(roots, parsed.doc, parsed.text, OPERATOR, now);
    } else {
      await skipQuestions(roots, parsed.doc, OPERATOR, now);
    }
    return Response.json({ ok: true, doc: parsed.doc });
  } catch (error) {
    const message = messageOf(error);
    return Response.json({ error: message }, { status: statusForQuestionError(message) });
  }
}
