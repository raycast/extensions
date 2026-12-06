import { lstat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { errnoCode } from "../errors";
import type { ConflictHandlers } from "../filesystem/create";
import { fingerprint } from "../filesystem/stat";
import { moveInto, type TransferDeps } from "../filesystem/transfer";
import type { OperationItem } from "../operations/types";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";

export interface CutItem {
  path: string;
  ino: number;
  dev: number;
  isDirectory: boolean;
}

export interface CutClipboard {
  operation: "cut";
  createdAt: number;
  items: CutItem[];
}

/** FileKit's own cut list. It is separate from the system clipboard and from Finder's ⌥⌘V. */
export const cutSpec: VersionedSpec<CutClipboard | null> = {
  key: "cut-clipboard",
  version: 1,
  fallback: () => null,
  validate: (data) => {
    if (data === null) {
      return null;
    }
    if (
      !isRecord(data) ||
      data.operation !== "cut" ||
      typeof data.createdAt !== "number" ||
      !Array.isArray(data.items)
    ) {
      return undefined;
    }
    const items = data.items.filter(
      (i): i is CutItem =>
        isRecord(i) &&
        typeof i.path === "string" &&
        i.path.startsWith("/") &&
        typeof i.ino === "number" &&
        typeof i.dev === "number" &&
        typeof i.isDirectory === "boolean",
    );
    return items.length > 0 ? { operation: "cut", createdAt: data.createdAt, items } : null;
  },
};

export function createCutStore(storage: KeyValueStore) {
  return createVersionedStore(storage, cutSpec);
}

export async function buildCut(paths: string[], now = Date.now()): Promise<CutClipboard> {
  const items: CutItem[] = [];
  for (const path of paths) {
    const info = await lstat(path);
    items.push({ path, ino: info.ino, dev: info.dev, isDirectory: info.isDirectory() });
  }
  return { operation: "cut", createdAt: now, items };
}

export type PasteOutcome =
  | { item: CutItem; result: "moved"; to: string; record: OperationItem }
  | { item: CutItem; result: "already-here" }
  | { item: CutItem; result: "skipped"; reason: string }
  | { item: CutItem; result: "failed"; reason: string; keep: boolean };

export interface PasteResult {
  outcomes: PasteOutcome[];
  /** What stays in the cut list: items that were skipped or failed for a reason that may go away. */
  remaining: CutItem[];
}

/**
 * Moves every cut item into `destDir`. Each source must still be the same item (inode and device)
 * that was cut. Items that fail stay in the cut list; items that vanished or changed identity don't.
 */
export async function pasteCut(
  cut: CutClipboard,
  destDir: string,
  handlers: ConflictHandlers,
  deps?: TransferDeps,
): Promise<PasteResult> {
  const outcomes: PasteOutcome[] = [];
  for (const item of cut.items) {
    let info;
    try {
      info = await lstat(item.path);
    } catch (error) {
      const gone = errnoCode(error) === "ENOENT";
      outcomes.push({
        item,
        result: "failed",
        reason: gone ? `${basename(item.path)} no longer exists` : (error as Error).message,
        keep: !gone,
      });
      continue;
    }
    if (info.ino !== item.ino || info.dev !== item.dev) {
      outcomes.push({
        item,
        result: "failed",
        reason: `${basename(item.path)} was replaced by a different item`,
        keep: false,
      });
      continue;
    }
    if (dirname(item.path) === destDir) {
      outcomes.push({ item, result: "already-here" });
      continue;
    }
    try {
      const result = await moveInto(item.path, destDir, handlers, deps);
      if (result.status === "skipped") {
        outcomes.push({ item, result: "skipped", reason: `${basename(result.path)} already exists` });
        continue;
      }
      const print = await fingerprint(result.path, { tree: true });
      if (!print) {
        throw new Error(`${basename(result.path)} disappeared after the move`);
      }
      outcomes.push({
        item,
        result: "moved",
        to: result.path,
        record: { path: result.path, originalPath: item.path, fingerprint: print },
      });
    } catch (error) {
      outcomes.push({ item, result: "failed", reason: (error as Error).message, keep: true });
    }
  }
  const remaining = outcomes
    .filter((o) => o.result === "skipped" || (o.result === "failed" && o.keep))
    .map((o) => o.item);
  return { outcomes, remaining };
}
