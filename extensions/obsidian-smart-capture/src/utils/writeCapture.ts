import { constants } from "fs";
import { lstat, mkdir, open } from "fs/promises";
import path from "path";

export async function writeCapture(vaultPath: string, folder: string, title: string, data: string): Promise<void> {
  const parts = folder.split("/").filter(Boolean);
  if (
    !path.isAbsolute(vaultPath) ||
    path.win32.isAbsolute(folder) ||
    /[\\:\0]/.test(folder) ||
    parts.some((part) => part === "." || part === "..") ||
    /[\\/:\0]/.test(title) ||
    !title.replace(/\.md$/i, "").replace(/[.\s]/g, "")
  ) {
    throw new Error("Choose a relative folder and a valid note title.");
  }

  let directory = path.resolve(vaultPath);
  if (!(await lstat(directory)).isDirectory()) throw new Error("Invalid vault directory.");
  // Create one level at a time so recursive mkdir cannot follow links outside the vault.
  for (const part of parts) {
    directory = path.join(directory, part);
    try {
      await mkdir(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    if (!(await lstat(directory)).isDirectory()) throw new Error("Invalid capture folder.");
  }

  const note = path.join(directory, /\.md$/i.test(title) ? title : title + ".md");
  const { O_RDWR, O_APPEND, O_NOFOLLOW, O_NONBLOCK, O_CREAT } = constants;
  const file = await open(note, O_RDWR | O_APPEND | O_CREAT | O_NOFOLLOW | O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("Expected a regular Markdown file.");
    const last = Buffer.alloc(1);
    if (stat.size) await file.read(last, 0, 1, stat.size - 1);
    const separator = stat.size && last[0] !== 10 && !data.startsWith("\n") ? "\n" : "";
    await file.appendFile(separator + data);
  } finally {
    await file.close();
  }
}
