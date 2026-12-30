import { environment } from "@raycast/api";
import { mkdirSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// These files are tiny, so waiting for each one takes less time than handing it to another thread.

/** How long, in milliseconds, an action is remembered. Sonora takes up to 7 seconds to show a change. */
const REMEMBER_FOR = 30_000;

const folder = () => join(environment.supportPath, "recent");

/** The file that stands for an action. */
function fileFor(action: string) {
  const name = Buffer.from(action).toString("hex");
  if (name.length <= 200) return join(folder(), name);
  // Too long for a file name. Loading this takes longer than the rest, so it's only done when needed.
  const { createHash } = process.getBuiltinModule("node:crypto");
  return join(folder(), createHash("sha256").update(action).digest("hex"));
}

/** How long ago, in milliseconds, a file was made, if it's there. */
function ageOf(path: string) {
  const file = statSync(path, { throwIfNoEntry: false });
  return file && Date.now() - file.mtimeMs;
}

function forgetOld() {
  for (const file of readdirSync(folder())) {
    const path = join(folder(), file);
    if ((ageOf(path) ?? 0) >= REMEMBER_FOR) rmSync(path, { force: true });
  }
}

/**
 * Remembers an action for a while. False when it was already remembered, so pressing a hotkey twice doesn't do it twice.
 * Only one of two runs at the same time can create the file.
 */
export function claim(action: string) {
  try {
    mkdirSync(folder(), { recursive: true });
    forgetOld();
    writeFileSync(fileFor(action), "", { flag: "wx" });
    return true;
  } catch (error) {
    // Without a place to remember it, the action still goes ahead.
    return (error as NodeJS.ErrnoException).code !== "EEXIST";
  }
}

/**
 * For a change that depends on how it is now, like switching something on or off. Quick presses run at the same time, so
 * each one waits for the last.
 */
export async function oneAtATime<T>(what: string, change: () => Promise<T>) {
  const changing = `change ${what}`;
  while (!claim(changing)) {
    const since = madeAt(changing);
    // The last one just finished.
    if (since === undefined) continue;
    // Raycast can stop a command halfway, and a change rarely takes this long. Only one of those waiting may clear it,
    // or another could clear what the first one then claimed.
    if (Date.now() - since >= 1_000 && claim(`${changing} after ${since}`)) release(changing);
    else await new Promise((resolve) => setTimeout(resolve, 5));
  }
  try {
    return await change();
  } finally {
    release(changing);
  }
}

/** When an action was remembered, if it still is. */
function madeAt(action: string) {
  return statSync(fileFor(action), { throwIfNoEntry: false })?.mtimeMs;
}

/** Whether the action was remembered less than `within` milliseconds ago. */
export function isRemembered(action: string, within = REMEMBER_FOR) {
  try {
    return (ageOf(fileFor(action)) ?? within) < within;
  } catch {
    return false;
  }
}

/**
 * For actions that need a second run to confirm. False the first time, and for any that follows within a second of the
 * last, so pressing over and over never confirms.
 */
export function isConfirmed(action: string) {
  if (claim(action)) return false;
  if (isRemembered(action, 1_000)) {
    remindOf(action);
    return false;
  }
  release(action);
  return true;
}

/** Counts from now again. */
function remindOf(action: string) {
  try {
    const now = new Date();
    utimesSync(fileFor(action), now, now);
  } catch {
    // It still counts from before.
  }
}

export function release(action: string) {
  try {
    rmSync(fileFor(action), { force: true });
  } catch {
    // It's forgotten after a while anyway.
  }
}
