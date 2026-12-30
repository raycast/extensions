import fs from "node:fs/promises";
import path from "node:path";

/** Atomically write text via a same-directory temp file + rename; cleans up on failure. */
export async function writeTextAtomic(filePath: string, content: string): Promise<void> {
  const temp = `${filePath}.${process.pid}.tmp`;
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await fs.writeFile(temp, content, "utf8");
    await fs.rename(temp, filePath);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Atomically write a JSON value with 2-space indentation. */
export async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await writeTextAtomic(filePath, JSON.stringify(value, null, 2));
}
