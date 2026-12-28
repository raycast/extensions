import fs from "node:fs";
import path from "node:path";
import { withFileLock } from "./file-lock.js";
import type { Follow } from "./follow.js";
import { readJson, writeJsonAtomic } from "./jobs/files.js";

// The followed channels on disk, one file each, in the extension's own folder. The background check and the view both
// change them, so every change is made on what the file says then, under the file's lock: neither undoes the other's.

export function followsRoot(supportPath: string): string {
  return path.join(supportPath, "follows");
}

const fileOf = (root: string, id: string) => path.join(root, `${id}.json`);

export function readFollow(root: string, id: string): Follow | undefined {
  return readJson<Follow>(fileOf(root, id));
}

/** Every followed channel, the latest first. */
export function readFollows(root: string): Follow[] {
  let names: string[];
  try {
    names = fs.readdirSync(root);
  } catch {
    return [];
  }
  return names
    .filter((name) => /^[0-9a-f-]{36}\.json$/.test(name))
    .map((name) => readFollow(root, name.slice(0, -".json".length)))
    .filter((follow) => follow !== undefined)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function createFollow(root: string, follow: Follow): void {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  writeJsonAtomic(fileOf(root, follow.id), follow);
}

/** Change a follow as it is on disk now; undefined when it is gone (nothing brings back one that was removed). */
export async function updateFollow(
  root: string,
  id: string,
  change: (follow: Follow) => void,
): Promise<Follow | undefined> {
  if (!fs.existsSync(fileOf(root, id))) return undefined;
  return withFileLock(`${fileOf(root, id)}.lock`, { pollMs: 25, waitMs: 60_000 }, () => {
    const follow = readFollow(root, id);
    if (!follow) return undefined;
    change(follow);
    writeJsonAtomic(fileOf(root, id), follow);
    return follow;
  });
}

/** Forget a follow. Resolves with what it was at the end; undefined when it was gone already. */
export async function removeFollow(root: string, id: string): Promise<Follow | undefined> {
  if (!fs.existsSync(fileOf(root, id))) return undefined;
  return withFileLock(`${fileOf(root, id)}.lock`, { pollMs: 25, waitMs: 60_000 }, () => {
    const follow = readFollow(root, id);
    fs.rmSync(fileOf(root, id), { force: true });
    return follow;
  });
}

const LAST_RUN = "last-run";

/** Raycast ran the check in the background: the view tells from it whether it does so at all. */
export function markBackgroundRun(root: string): void {
  try {
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(root, LAST_RUN), "");
  } catch {
    /* only a hint is lost */
  }
}

export function lastBackgroundRun(root: string): number | undefined {
  return fs.statSync(path.join(root, LAST_RUN), { throwIfNoEntry: false })?.mtimeMs;
}
