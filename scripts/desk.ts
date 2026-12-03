import fs from "node:fs/promises";
import path from "node:path";
import { runDesk } from "../src/lib/desk/cli";

const main = async (): Promise<void> => {
  const outputsRoot =
    process.env.SSNN_OUTPUTS_ROOT ??
    path.join(process.env.HOME ?? "/Users/sandboxsansan", "Projects/ssnn-outputs");

  const result = await runDesk(process.argv.slice(2), {
    outputsRoot,
    readFile: (p) => fs.readFile(p),
    now: () => new Date(),
  });

  process.stdout.write(`${result.stdout}\n`);
  if (result.stderr) process.stderr.write(`${result.stderr}\n`);
  process.exitCode = result.code;
};

void main();
