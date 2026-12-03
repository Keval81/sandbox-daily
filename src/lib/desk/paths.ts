import path from "node:path";

const defaultOutputsRoot = (): string =>
  process.env.SSNN_OUTPUTS_ROOT ??
  path.join(process.env.HOME ?? "/Users/sandboxsansan", "Projects/ssnn-outputs");

export const deskRoots = (
  outputsRoot: string = defaultOutputsRoot()
): { commissions: string; questions: string; researchDocs: string } => ({
  commissions: path.join(outputsRoot, "commissions"),
  questions: path.join(outputsRoot, "questions"),
  researchDocs: path.join(outputsRoot, "research-docs"),
});
