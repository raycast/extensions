import { constants as fsConstants } from "node:fs";
import { copyFile, cp, lstat, mkdir, rm, stat, utimes } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { ConflictHandlers } from "../filesystem/create";
import { splitName } from "../filesystem/names";
import { fingerprint } from "../filesystem/stat";
import { publishTemp, renameNoReplace, tempPathIn } from "../filesystem/transfer";
import type { OperationItem } from "../operations/types";
import { VERSIONS_DIR } from "./compare";
import type { SyncAction } from "./plan";

export interface SyncRoots {
  a: string;
  b: string;
}

export interface SyncResult {
  items: OperationItem[];
  createdFolders: string[];
  done: number;
  failed: { rel: string; reason: string }[];
  /** Where replaced and removed items were kept, if any. */
  versions?: string;
  /** Stopped early by the signal. Everything in `items` was done and can still be undone. */
  cancelled?: boolean;
}

export interface SyncContext {
  handlers: ConflictHandlers;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  /** Names used for "keep both" copies: "Report (from Laptop).pdf". */
  sideNames?: { a: string; b: string };
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

/** Creates the parent folders of `path` up to `root`, remembering the ones that didn't exist. */
async function ensureParents(root: string, path: string, created: string[]) {
  const missing: string[] = [];
  for (let dir = dirname(path); dir.length > root.length; dir = dirname(dir)) {
    if (await stat(dir).catch(() => undefined)) break;
    missing.unshift(dir);
  }
  for (const dir of missing) {
    await mkdir(dir).catch((e) => {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    });
    created.push(dir);
  }
}

/** Copies a file or folder to a hidden temp path next to `target`, keeping modification times. */
async function copyToTemp(source: string, target: string): Promise<string> {
  const info = await lstat(source);
  const temp = tempPathIn(dirname(target), info.isDirectory() ? "" : splitName(basename(target)).ext);
  if (info.isDirectory()) {
    await cp(source, temp, {
      recursive: true,
      errorOnExist: true,
      force: false,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    });
  } else {
    await copyFile(source, temp, fsConstants.COPYFILE_EXCL);
    await utimes(temp, info.atime, info.mtime);
  }
  return temp;
}

async function placeCopy(source: string, target: string) {
  const temp = await copyToTemp(source, target);
  try {
    await renameNoReplace(temp, target);
  } catch (error) {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Carries out a sync plan. Nothing is overwritten or deleted: an item about to be replaced or removed
 * is first moved into "<root>/.FileKit Versions/<date>/…" on the same drive, and every change is
 * recorded so Undo can reverse it. Copies keep their modification time, so running the same sync
 * again (after an interruption) only does what's left.
 */
export async function executeSync(actions: SyncAction[], roots: SyncRoots, ctx: SyncContext): Promise<SyncResult> {
  const result: SyncResult = { items: [], createdFolders: [], done: 0, failed: [] };
  const run = stamp();
  const total = actions.reduce((n, a) => n + Math.max(1, a.bytes), 0);
  let progressed = 0;
  const root = (side: "a" | "b") => (side === "a" ? roots.a : roots.b);
  const versionsOf = (side: "a" | "b") => join(root(side), VERSIONS_DIR, run);

  const moveAside = async (side: "a" | "b", rel: string): Promise<string> => {
    const kept = join(versionsOf(side), rel);
    await mkdir(dirname(kept), { recursive: true });
    await renameNoReplace(join(root(side), rel), kept);
    result.versions = join(root(side), VERSIONS_DIR);
    return kept;
  };

  for (const action of actions) {
    if (ctx.signal?.aborted) {
      // Return what was done so far instead of throwing it away: the caller records it for Undo.
      result.cancelled = true;
      break;
    }
    if (action.kind === "skip") continue;
    const source = join(root(action.from), action.rel);
    const target = join(root(action.to), action.rel);
    try {
      switch (action.kind) {
        case "copy": {
          if (await lstat(target).catch(() => undefined)) throw new Error("Something already exists there");
          await ensureParents(root(action.to), target, result.createdFolders);
          if (action.isDir && action.bytes === 0 && !(await stat(source)).isDirectory())
            throw new Error("Not a folder");
          await placeCopy(source, target);
          const print = await fingerprint(target, { tree: true });
          if (print) result.items.push({ path: target, fingerprint: print });
          break;
        }
        case "replace": {
          const kept = await moveAside(action.to, action.rel);
          try {
            await placeCopy(source, target);
          } catch (error) {
            await renameNoReplace(kept, target).catch(() => undefined);
            throw error;
          }
          const print = await fingerprint(target, { tree: true });
          if (print) result.items.push({ path: target, fingerprint: print, backupPath: kept });
          break;
        }
        case "remove": {
          const kept = await moveAside(action.from, action.rel);
          const print = await fingerprint(kept, { tree: true });
          if (print)
            result.items.push({ path: kept, fingerprint: print, originalPath: join(root(action.from), action.rel) });
          break;
        }
        case "copy-both": {
          await ensureParents(root(action.to), target, result.createdFolders);
          const temp = await copyToTemp(source, target);
          const { base, ext } = splitName(basename(target));
          const label = ctx.sideNames?.[action.from] ?? (action.from === "a" ? "source" : "destination");
          const r = await publishTemp(temp, dirname(target), `${base} (from ${label})${ext}`, {
            ...ctx.handlers,
            policy: "keep-both",
          });
          if (r.status === "created") {
            const print = await fingerprint(r.path);
            if (print) result.items.push({ path: r.path, fingerprint: print });
          }
          break;
        }
      }
      result.done += 1;
    } catch (error) {
      if (ctx.signal?.aborted) {
        result.cancelled = true;
        break;
      }
      result.failed.push({ rel: action.rel, reason: error instanceof Error ? error.message : String(error) });
    }
    progressed += Math.max(1, action.bytes);
    ctx.onProgress?.(progressed / total);
  }
  return result;
}
