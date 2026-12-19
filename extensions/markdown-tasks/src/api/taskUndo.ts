import { promises as fs } from "fs";
import { NoteChange, recordChanges, updateNote } from "./noteWrite";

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

export class PartialTaskUpdateError extends Error {
  constructor(readonly entry: UndoEntry, readonly cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = "PartialTaskUpdateError";
  }
}

function addUndoEntry(label: string, changes: NoteChange[]): UndoEntry | undefined {
  const byFile = new Map<string, FileSnapshot>();
  for (const change of changes) {
    const first = byFile.get(change.file);
    byFile.set(change.file, { file: change.file, before: first?.before ?? change.before, after: change.after });
  }
  const files = [...byFile.values()].filter((f) => f.after !== f.before);
  if (!files.length) return undefined;
  const entry = { label, files };
  stack.push(entry);
  if (stack.length > MAX_ENTRIES) stack.shift();
  return entry;
}

/** Retains the completed writes for undo even if a later write fails. */
export async function withUndo(label: string, work: () => Promise<void>): Promise<void> {
  const changes: NoteChange[] = [];
  try {
    await recordChanges(changes, work);
  } catch (cause) {
    const entry = addUndoEntry(`Partial update: ${label}`, changes);
    if (entry) throw new PartialTaskUpdateError(entry, cause);
    throw cause;
  }
  addUndoEntry(label, changes);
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
