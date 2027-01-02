import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { utimesSync } from "node:fs";
import {
  mkdir,
  readdir,
  rename,
  rm,
  rmdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";

export const PRESET_STORAGE_LOCK_DIRECTORY = join(
  tmpdir(),
  "raycast-multi-ai-chat-presets.lock",
);

// Raycast runs every command in a thread of one long-lived process, so a command
// that Raycast stops mid-operation leaves a lock whose process is still alive.
// The owner therefore keeps touching its file; one that stays untouched is
// abandoned. Must stay well under the wait limit so a contender can recover it.
const HEARTBEAT_MS = 1_000;
const ABANDONED_AFTER_MS = 5_000;
const WAIT_LIMIT_MS = 10_000;

interface OwnerWatch {
  heartbeat: string;
  unchangedMs: number;
  checkedAt: number;
}

const heldLocks = new AsyncLocalStorage<ReadonlySet<string>>();

export async function withPresetStorageLock<T>(
  directory: string,
  operation: () => Promise<T>,
): Promise<T> {
  const lockDirectory = resolve(directory);
  const inherited = heldLocks.getStore();
  if (inherited?.has(lockDirectory)) return operation();

  await mkdir(dirname(lockDirectory), { recursive: true });
  const owner = `owner-${process.pid}-${randomUUID()}`;
  const candidate = `${lockDirectory}.${owner}`;
  await mkdir(candidate);
  try {
    await writeFile(join(candidate, owner), "", { flag: "wx", mode: 0o600 });
    const watch: OwnerWatch = {
      heartbeat: "",
      unchangedMs: 0,
      checkedAt: performance.now(),
    };
    const deadline = watch.checkedAt + WAIT_LIMIT_MS;
    for (;;) {
      try {
        // A populated directory cannot replace another populated directory.
        // Publishing the owner and acquiring the lock are one atomic rename.
        await rename(candidate, lockDirectory);
        break;
      } catch (error) {
        if (!hasCode(error, "EEXIST", "ENOTEMPTY")) throw error;
      }
      await removeAbandonedOwner(lockDirectory, watch);
      if (performance.now() >= deadline) {
        throw new Error(
          "Another Raycast window is still updating saved prompts. Try again.",
        );
      }
      await setTimeout(10);
    }

    const heartbeat = startHeartbeat(join(lockDirectory, owner));
    try {
      return await heldLocks.run(
        new Set([...(inherited ?? []), lockDirectory]),
        operation,
      );
    } finally {
      clearInterval(heartbeat);
      await removeOwner(lockDirectory, owner);
    }
  } finally {
    await rm(candidate, { recursive: true, force: true });
  }
}

function startHeartbeat(ownerFile: string): NodeJS.Timeout {
  // Synchronous so slow iCloud reads filling the thread pool can't delay it.
  const heartbeat = setInterval(() => {
    const now = new Date();
    try {
      utimesSync(ownerFile, now, now);
    } catch {
      // Throwing from a timer would crash the command. A missed heartbeat only
      // lets a contender treat this lock as abandoned.
    }
  }, HEARTBEAT_MS);
  return heartbeat.unref();
}

async function removeAbandonedOwner(
  directory: string,
  watch: OwnerWatch,
): Promise<void> {
  const now = performance.now();
  // After sleep the clock can jump before a live owner gets to run again, so a
  // single check never counts for more than one heartbeat.
  const elapsed = Math.min(now - watch.checkedAt, HEARTBEAT_MS);
  watch.checkedAt = now;

  let entries: string[];
  try {
    entries = await readdir(directory);
  } catch (error) {
    if (hasCode(error, "ENOENT")) return;
    throw error;
  }
  for (const owner of entries) {
    const match = /^owner-(\d+)-[\da-f-]+$/.exec(owner);
    if (!match) continue;
    if (!isProcessAlive(Number(match[1]))) {
      await removeOwner(directory, owner);
      continue;
    }

    let heartbeat: string;
    try {
      heartbeat = `${owner}:${(await stat(join(directory, owner))).mtimeMs}`;
    } catch (error) {
      if (hasCode(error, "ENOENT")) continue;
      throw error;
    }
    if (heartbeat !== watch.heartbeat) {
      watch.heartbeat = heartbeat;
      watch.unchangedMs = 0;
      continue;
    }
    watch.unchangedMs += elapsed;
    if (watch.unchangedMs >= ABANDONED_AFTER_MS) {
      await removeOwner(directory, owner);
    }
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !hasCode(error, "ESRCH");
  }
}

async function removeOwner(directory: string, owner: string): Promise<void> {
  await rm(join(directory, owner), { force: true });
  try {
    // A contender may already have replaced the now-empty directory. Its
    // distinct owner file makes rmdir fail rather than releasing its lock.
    await rmdir(directory);
  } catch (error) {
    if (!hasCode(error, "ENOENT", "ENOTEMPTY", "EEXIST")) throw error;
  }
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    codes.includes(String(error.code))
  );
}
