import { environment } from "@raycast/api";
import { mkdir, rmdir, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

const ABANDONED = 30_000;

export async function inTurn<T>(work: () => Promise<T>, onWait: () => void, signal?: AbortSignal) {
  const lock = join(environment.supportPath, "launching");
  await mkdir(environment.supportPath, { recursive: true });
  for (;;) {
    signal?.throwIfAborted();
    try {
      await mkdir(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const held = await stat(lock).catch(() => undefined);
    if (held && Date.now() - held.mtimeMs > ABANDONED) await rmdir(lock).catch(() => {});
    else {
      onWait();
      await setTimeout(300, undefined, { signal });
    }
  }
  const timer = setInterval(() => utimes(lock, new Date(), new Date()).catch(() => {}), 5000);
  try {
    return await work();
  } finally {
    clearInterval(timer);
    await rmdir(lock).catch(() => {});
  }
}
