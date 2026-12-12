import { open, readFile, stat, unlink } from "node:fs/promises";

export interface FileLockOptions {
  /** A lock older than this is from a command that died: take it over. */
  staleMs?: number;
  /** Give up waiting after this long. */
  timeoutMs?: number;
  retryMs?: number;
}

let counter = 0;

/**
 * Runs `fn` while holding `lockPath`, a file created exclusively. Commands, the widget and
 * background runs are separate processes, so this is what keeps their read-change-save
 * steps from overwriting each other.
 */
export async function withFileLock<T>(lockPath: string, fn: () => Promise<T>, opts: FileLockOptions = {}): Promise<T> {
  const { staleMs = 15_000, timeoutMs = 10_000, retryMs = 25 } = opts;
  const token = `${process.pid}:${Date.now()}:${++counter}`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const handle = await open(lockPath, "wx");
      try {
        await handle.writeFile(token, "utf-8");
      } finally {
        await handle.close();
      }
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const age = await stat(lockPath).then(
        (s) => Date.now() - s.mtimeMs,
        () => undefined,
      );
      if (age === undefined) continue; // released meanwhile
      if (age > staleMs) {
        await unlink(lockPath).catch(() => undefined);
        continue;
      }
      if (Date.now() > deadline) throw new Error("Busy data is being saved by another command. Try again.");
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }
  try {
    return await fn();
  } finally {
    // Only remove our own lock: a stale one may have been taken over.
    const holder = await readFile(lockPath, "utf-8").catch(() => undefined);
    if (holder === token) await unlink(lockPath).catch(() => undefined);
  }
}
