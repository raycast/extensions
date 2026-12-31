import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";

const owners = new Map<string, Promise<unknown>>();

// Only the lock lives in SQLite. Draft data stays in Raycast LocalStorage.
// Serialise within a command, and fail closed on persistent cross-process contention.
export function withDraftLock<T>(root: string, key: string, action: () => Promise<T>): Promise<T> {
  const directory = join(root, "draft-locks");
  const path = join(directory, createHash("sha256").update(key).digest("hex") + ".sqlite");
  const work = (owners.get(path) ?? Promise.resolve())
    .catch(() => {})
    .then(async () => {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const file = await open(
        path,
        constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW | constants.O_NONBLOCK,
        0o600,
      );
      try {
        const info = await file.stat();
        if (!info.isFile() || info.mode & 0o077 || info.uid !== process.getuid?.())
          throw new Error("Unsafe draft lock");
      } finally {
        await file.close();
      }
      const lock = new DatabaseSync(path);
      try {
        lock.exec("PRAGMA busy_timeout=0");
        for (let n = 0; ; n++) {
          try {
            lock.exec("BEGIN IMMEDIATE");
            break;
          } catch (cause) {
            if (n >= 50 || ![5, 6].includes((cause as { errcode?: number }).errcode ?? 0)) throw cause;
            await wait(20);
          }
        }
        return await action();
      } finally {
        lock.close();
      }
    });
  owners.set(path, work);
  void work
    .finally(() => {
      if (owners.get(path) === work) owners.delete(path);
    })
    .catch(() => {});
  return work;
}
