import { environment } from "@raycast/api";
import { Stats } from "node:fs";
import { mkdir, readdir, rm, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

const ABANDONED = 30_000;
const BEAT = 1000;

const owner = async (lock: string) => {
  const [held, claims] = await Promise.all([stat(lock).catch(() => undefined), readdir(lock).catch(() => [])]);
  return `${held?.ino} ${claims.length}`;
};

async function takeOver(lock: string, { ino, mtimeMs }: Stats, signal?: AbortSignal) {
  await setTimeout(2.5 * BEAT, undefined, { signal });
  try {
    if ((await stat(lock)).mtimeMs !== mtimeMs) return false;
    await mkdir(join(lock, String(mtimeMs)));
    return (await stat(lock)).ino === ino;
  } catch {
    return false;
  }
}

export async function inTurn<T>(work: () => Promise<T>, onWait: () => void, signal?: AbortSignal, name = "launching") {
  const lock = join(environment.supportPath, name);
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
    if (held && Date.now() - held.mtimeMs > ABANDONED && (await takeOver(lock, held, signal))) break;
    onWait();
    await setTimeout(300, undefined, { signal });
  }
  const timer = setInterval(() => utimes(lock, new Date(), new Date()).catch(() => {}), BEAT);
  const mine = await owner(lock);
  try {
    return await work();
  } finally {
    clearInterval(timer);
    if ((await owner(lock)) === mine) await rm(lock, { recursive: true, force: true }).catch(() => {});
  }
}
