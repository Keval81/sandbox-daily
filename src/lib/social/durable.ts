import { open, rename } from "node:fs/promises";
import path from "node:path";

interface Handle {
  writeFile: (data: string) => Promise<void>;
  sync: () => Promise<void>;
  close: () => Promise<void>;
}

interface Disk {
  open: (target: string, flags: string) => Promise<Handle>;
  rename: (from: string, to: string) => Promise<void>;
}

/**
 * Replaces a file so that after a crash or a power cut it holds the old words or the new, never neither. A queue
 * entry that forgot it had been published would be published again.
 */
export async function writeDurably(file: string, data: string, disk: Disk = { open, rename }): Promise<void> {
  const temp = `${file}.${process.pid}.tmp`;
  const written = await disk.open(temp, "w");
  try {
    await written.writeFile(data);
    await written.sync();
  } finally {
    await written.close();
  }
  await disk.rename(temp, file);
  const folder = await disk.open(path.dirname(file), "r");
  try {
    await folder.sync();
  } finally {
    await folder.close();
  }
}
