import { AsyncLocalStorage } from "async_hooks";
import { constants, promises as fs } from "fs";

export const CHANGED_ON_DISK = "Note changed on disk. Refresh and try again.";

const locks = new Map<string, Promise<unknown>>();

export interface NoteChange {
  file: string;
  before: string;
  after: string;
}

/** Collects the writes made inside `work`, as captured under the lock, for undo. */
const recorder = new AsyncLocalStorage<NoteChange[]>();

export async function recordChanges(work: () => Promise<void>): Promise<NoteChange[]> {
  const changes: NoteChange[] = [];
  await recorder.run(changes, work);
  return changes;
}

/** Runs `work` after every earlier write to `file` from this command has finished. */
export function withFileLock<T>(file: string, work: () => Promise<T>): Promise<T> {
  const previous = locks.get(file) ?? Promise.resolve();
  const run = previous.then(work, work);
  const settled = run.then(
    () => undefined,
    () => undefined
  );
  locks.set(file, settled);
  settled.then(() => {
    if (locks.get(file) === settled) locks.delete(file);
  });
  return run;
}

/**
 * Replaces an existing note's content with `update(content)`, one writer at a time.
 * Re-reads just before writing and stops if another app or command changed the note meanwhile,
 * so a stale copy never overwrites a newer edit. Never creates the file.
 */
export function updateNote(file: string, update: (content: string) => string): Promise<void> {
  return withFileLock(file, async () => {
    const content = await fs.readFile(file, "utf8");
    const next = update(content);
    if (next === content) return;
    if ((await fs.readFile(file, "utf8")) !== content) throw new Error(CHANGED_ON_DISK);
    const handle = await fs.open(file, constants.O_WRONLY | constants.O_TRUNC);
    try {
      await handle.writeFile(next, "utf8");
    } finally {
      await handle.close();
    }
    recorder.getStore()?.push({ file, before: content, after: next });
  });
}
