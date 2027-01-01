import { randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rmdir, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { environment } from "@raycast/api";

const locks = {
  refresh: { file: "oauth-refresh.lock", label: "awork sign-in", waitMs: 20000, retryMs: 100 },
  // A best-effort history update should not hold up opening a project or saving a task.
  activity: { file: "recent-activity.lock", label: "recent activity", waitMs: 1000, retryMs: 10 },
};

// A worker can only renew or release its own lease. A new holder's non-empty
// directory protects it even if the previous holder resumes after a long pause.
export async function withWorkerLock(
  name: keyof typeof locks,
  run: (assertOwner: () => Promise<void>) => Promise<void>,
) {
  const { file, label, waitMs, retryMs } = locks[name];
  await mkdir(environment.supportPath, { recursive: true });
  const lock = join(environment.supportPath, file);
  const id = randomUUID();
  const owner = join(lock, id);
  const staging = lock + "." + id;
  const deadline = Date.now() + waitMs;
  // Publish a populated directory atomically. A contender cannot claim an empty
  // directory between creating the lock and adding the owner marker.
  await mkdir(join(staging, id), { recursive: true });
  try {
    while (true) {
      try {
        await rename(staging, lock);
        break;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (!code || !["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(code)) throw error;
        const entries = await readdir(lock).catch(() => undefined);
        if (!entries && (code === "EPERM" || code === "EACCES")) throw error;
        if (entries?.length === 1) {
          const lease = join(lock, entries[0]);
          const info = await stat(lease).catch(() => undefined);
          if (info && Date.now() - info.mtimeMs > 5000) await rmdir(lease).catch(() => undefined);
        }
        // Only empty directories can be removed, never a successor's live lease.
        await rmdir(lock).catch(() => undefined);
        if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
        const time = new Date();
        await utimes(join(staging, id), time, time);
        await delay(retryMs);
      }
    }
  } catch (error) {
    await rmdir(join(staging, id))
      .then(() => rmdir(staging))
      .catch(() => undefined);
    throw error;
  }
  const heartbeat = setInterval(() => {
    const time = new Date();
    utimes(owner, time, time).catch(() => undefined);
  }, 1000);
  try {
    await run(async () => {
      await stat(owner);
    });
  } finally {
    clearInterval(heartbeat);
    await rmdir(owner)
      .then(() => rmdir(lock))
      .catch(() => undefined);
  }
}
