import { promises as fs } from "fs";
import { resolveNote } from "./captureTask.service";

interface FileSnapshot {
  file: string;
  before: string;
  after: string;
}

export interface UndoEntry {
  label: string;
  files: FileSnapshot[];
}

const MAX_ENTRIES = 20;
// Lives for the command session: undo covers changes made in the list you're looking at.
const stack: UndoEntry[] = [];

/**
 * Runs `work`, recording the notes it may change so the change can be undone.
 * Only files whose content actually changed are kept.
 */
export async function withUndo(
  rootPath: string,
  relativePaths: string[],
  label: string,
  work: () => Promise<void>
): Promise<void> {
  const files = await Promise.all(
    [...new Set(relativePaths)].map(async (rel) => {
      const file = await resolveNote(rootPath, rel);
      return { file, before: await fs.readFile(file, "utf8") };
    })
  );
  await work();
  const changed: FileSnapshot[] = [];
  for (const f of files) {
    const after = await fs.readFile(f.file, "utf8");
    if (after !== f.before) changed.push({ ...f, after });
  }
  if (!changed.length) return;
  stack.push({ label, files: changed });
  if (stack.length > MAX_ENTRIES) stack.shift();
}

export function lastUndo(): UndoEntry | undefined {
  return stack[stack.length - 1];
}

/**
 * Restores the notes from the most recent change. Refuses (and keeps the entry) when a note
 * was edited since, so undo never overwrites someone else's change.
 */
export async function undoLast(): Promise<UndoEntry | undefined> {
  const entry = lastUndo();
  if (!entry) return undefined;
  for (const f of entry.files) {
    const current = await fs.readFile(f.file, "utf8");
    if (current !== f.after) throw new Error("The note changed since, so this can't be undone.");
  }
  for (const f of entry.files) await fs.writeFile(f.file, f.before, "utf8");
  stack.pop();
  return entry;
}

/** For tests. */
export function clearUndo(): void {
  stack.length = 0;
}
