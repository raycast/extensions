import { environment } from "@raycast/api";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * One lock for every change to the stored timer, queue, history and connection.
 *
 * Each Raycast command runs on its own, and the menu bar ticks every 10 seconds, so two of them can
 * read the same stored state at once. The lock is a file in the extension's support folder, created
 * with O_EXCL, so it works across commands. Sections hold it only for LocalStorage reads and writes
 * and quick local process calls: network requests always happen outside it.
 */

/** A lock older than this was left by a command that stopped part way; it is taken over. */
const STALE_MS = 10_000;
const WAIT_MS = 25;
const GIVE_UP_MS = 8_000;
const GUARD_STALE_MS = 60_000;

const held = new AsyncLocalStorage<boolean>();

function lockFile(): string {
  mkdirSync(environment.supportPath, { recursive: true });
  return join(environment.supportPath, "state.lock");
}

function tryAcquire(file: string, token: string): boolean {
  try {
    writeFileSync(file, token, { flag: "wx" });
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    recoverStale(file);
    return false;
  }
}

/**
 * Remove an abandoned lock without ever removing a live one.
 *
 * Only the command holding a second, short-lived guard file may delete the lock, and it checks the
 * lock's age again while holding the guard. Two commands that both saw the same stale lock can no
 * longer both delete: the second one finds either no lock or a fresh one and leaves it alone. The
 * guarded section is synchronous (no awaits), so it is held for microseconds.
 */
function recoverStale(file: string): void {
  const guard = `${file}.recover`;
  try {
    writeFileSync(guard, "", { flag: "wx" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") return;
    // A guard can only be left behind if a command died inside the few synchronous lines below.
    try {
      if (Date.now() - statSync(guard).mtimeMs > GUARD_STALE_MS) unlinkSync(guard);
    } catch {
      // Gone meanwhile.
    }
    return;
  }
  try {
    if (Date.now() - statSync(file).mtimeMs > STALE_MS) unlinkSync(file);
  } catch {
    // Released meanwhile.
  } finally {
    try {
      unlinkSync(guard);
    } catch {
      // Already gone.
    }
  }
}

function release(file: string, token: string): void {
  try {
    if (readFileSync(file, "utf8") === token) unlinkSync(file);
  } catch {
    // Already gone.
  }
}

/** Run `fn` while holding the state lock. Nested calls in the same chain reuse the lock. */
export async function withStateLock<T>(fn: () => Promise<T>): Promise<T> {
  if (held.getStore()) return fn();
  const file = lockFile();
  const token = randomUUID();
  const deadline = Date.now() + GIVE_UP_MS;
  while (!tryAcquire(file, token)) {
    if (Date.now() > deadline) throw new Error("Kiri is busy. Try again in a moment.");
    await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  }
  try {
    return await held.run(true, fn);
  } finally {
    release(file, token);
  }
}
