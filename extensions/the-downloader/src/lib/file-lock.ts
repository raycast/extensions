import { randomUUID } from "node:crypto";
import fs from "node:fs";

// One process at a time, by a file that only one of them can make. Worker-safe: no Raycast here.

/** A lock not refreshed for this long was left by a process that ended. */
export const STALE_MS = 30_000;

export type LockOptions = {
  signal?: AbortSignal;
  /** How long to wait for a lock another process holds, in ms: 0 gives up at once, undefined waits for as long as it takes. */
  waitMs?: number;
  pollMs?: number;
};

const isStale = (file: string) => {
  const made = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
  return made !== undefined && Date.now() - made > STALE_MS;
};

/**
 * Remove a lock that was left behind. Several processes may find it at once, and one of them may have put its own in
 * its place by now: it is moved aside first, which only one can do, and is put back when it turns out to be in use.
 */
function takeAway(file: string): void {
  const aside = `${file}.${randomUUID()}`;
  try {
    fs.renameSync(file, aside);
  } catch {
    // Another was faster, or it is in use at this very moment: looked at again.
    return;
  }
  try {
    if (!isStale(aside)) fs.copyFileSync(aside, file, fs.constants.COPYFILE_EXCL);
  } finally {
    fs.rmSync(aside, { force: true });
  }
}

/**
 * Run `work` while no other process holds `file`, and resolve with what it gave; undefined when another holds it and
 * `waitMs` is over. The lock is refreshed while `work` runs, so a long one is not taken for one left behind.
 */
export async function withFileLock<T>(
  file: string,
  o: LockOptions,
  work: () => Promise<T> | T,
): Promise<T | undefined> {
  const mine = `${process.pid} ${Math.random()}`;
  const giveUpAt = o.waitMs === undefined ? Infinity : Date.now() + o.waitMs;
  for (;;) {
    if (o.signal?.aborted) throw o.signal.reason;
    try {
      fs.writeFileSync(file, mine, { flag: "wx" });
      break;
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      // On Windows a lock that is just being deleted refuses with EPERM or EBUSY for a moment.
      if (code !== "EEXIST" && !(process.platform === "win32" && (code === "EPERM" || code === "EBUSY"))) throw error;
      if (isStale(file)) {
        takeAway(file);
        if (!fs.existsSync(file)) continue;
      }
      if (Date.now() >= giveUpAt) return undefined;
      await new Promise((resolve) => setTimeout(resolve, o.pollMs ?? 200));
    }
  }
  const beat = setInterval(() => {
    try {
      fs.utimesSync(file, new Date(), new Date());
    } catch {
      /* gone: nothing to keep */
    }
  }, STALE_MS / 6);
  try {
    return await work();
  } finally {
    clearInterval(beat);
    try {
      // Never another process's lock: this one may have been taken for a stale one while the computer slept.
      if (fs.readFileSync(file, "utf8") === mine) fs.rmSync(file, { force: true });
    } catch {
      /* gone already */
    }
  }
}
