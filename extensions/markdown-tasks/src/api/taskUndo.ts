import { promises as fs } from "fs";
import { recordChanges, updateNote } from "./noteWrite";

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
 * Runs `work`, recording the notes it changes so the change can be undone. Each note's before and
 * after are taken inside its write lock, so a concurrent edit to the same note is never folded in.
 */
export async function withUndo(label: string, work: () => Promise<void>): Promise<void> {
  const byFile = new Map<string, FileSnapshot>();
  for (const change of await recordChanges(work)) {
    const first = byFile.get(change.file);
    byFile.set(change.file, { file: change.file, before: first?.before ?? change.before, after: change.after });
  }
  const changed = [...byFile.values()].filter((f) => f.after !== f.before);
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
  // Restore in reverse order, so a move puts the task back in its source before removing the copy
  // it made. If a restore fails, put back the notes already restored, so the task is never lost.
  const restored: FileSnapshot[] = [];
  try {
    for (const f of [...entry.files].reverse()) {
      await updateNote(f.file, (content) => {
        if (content !== f.after) throw new Error("The note changed since, so this can't be undone.");
        return f.before;
      });
      restored.push(f);
    }
  } catch (error) {
    for (const f of restored.reverse()) {
      await updateNote(f.file, (content) => (content === f.before ? f.after : content)).catch(() => undefined);
    }
    throw error;
  }
  stack.pop();
  return entry;
}

/** For tests. */
export function clearUndo(): void {
  stack.length = 0;
}
