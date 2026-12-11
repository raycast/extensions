import { readdir, rm, rmdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { compareWithDisk, IGNORABLE_NAMES } from "../filesystem/stat";
import { relocateAll } from "../rename/relocate";
import { renameNoReplace } from "../filesystem/transfer";
import { setDates, setMode, writeComment } from "../macos/metadata";
import { writeTags } from "../macos/tags";
import { type FileOperation, isRelocating, type OperationItem, type OperationStatus } from "./types";

export type ItemOutcome =
  | { path: string; result: "trashed" }
  | { path: string; result: "restored" }
  | { path: string; result: "already-gone" }
  | { path: string; result: "refused"; reason: string };

export interface UndoResult {
  status: OperationStatus;
  outcomes: ItemOutcome[];
  summary: string;
}

async function isEffectivelyEmpty(path: string): Promise<boolean> {
  const entries = await readdir(path);
  return entries.every((entry) => IGNORABLE_NAMES.has(entry));
}

async function checkItem(
  item: OperationItem,
  emptyFolderRequired: boolean,
  trashing: boolean,
): Promise<{ ok: true } | ItemOutcome> {
  const diff = await compareWithDisk(item.path, item.fingerprint);
  const name = basename(item.path);
  switch (diff) {
    case "missing":
      return { path: item.path, result: "already-gone" };
    case "replaced":
      return { path: item.path, result: "refused", reason: `${name} was replaced by a different item` };
    case "modified":
      return { path: item.path, result: "refused", reason: `${name} has changed since then` };
    case "unchecked":
      // Moving a big folder back loses nothing; trashing it could take files added since.
      if (!trashing) return { ok: true };
      return {
        path: item.path,
        result: "refused",
        reason: `${name} is too large to check for changes, so it wasn't moved to the Trash. Remove it yourself if you no longer need it`,
      };
    case "same":
      if (emptyFolderRequired && item.fingerprint.isDirectory && !(await isEffectivelyEmpty(item.path))) {
        return { path: item.path, result: "refused", reason: `${name} is no longer empty` };
      }
      return { ok: true };
  }
}

/**
 * Undoes an operation. Produced items (created, copied, converted…) go to the Trash if unchanged;
 * moved or renamed items go back if unchanged and their old spot is still free. Nothing is
 * deleted permanently and nothing is overwritten.
 */
export async function undoOperation(op: FileOperation, trash: (path: string) => Promise<void>): Promise<UndoResult> {
  const outcomes: ItemOutcome[] = [];
  const relocating = isRelocating(op.type);
  const syncing = op.type === "sync";

  const toRestore: OperationItem[] = [];

  for (const item of [...op.items].reverse()) {
    // A created folder must still be empty. Copies and extractions carry a tree digest instead.
    const trashing = !(op.type === "metadata" || op.type === "edit" || relocating || (syncing && item.originalPath));
    const check = await checkItem(item, op.type === "create-folder", trashing);
    if ("result" in check) {
      outcomes.push(check);
      continue;
    }
    if (op.type === "metadata") {
      const prev = item.previous ?? {};
      try {
        if (prev.tags) await writeTags({ [item.path]: prev.tags });
        if (prev.modifiedMs !== undefined || prev.createdMs !== undefined)
          await setDates(item.path, { modifiedMs: prev.modifiedMs, createdMs: prev.createdMs });
        if (prev.comment !== undefined) await writeComment(item.path, prev.comment);
        if (prev.mode !== undefined) await setMode(item.path, prev.mode);
        outcomes.push({ path: item.path, result: "restored" });
      } catch (error) {
        outcomes.push({
          path: item.path,
          result: "refused",
          reason: `Couldn't restore ${basename(item.path)}: ${(error as Error).message}`,
        });
      }
      continue;
    }
    if (op.type === "edit" || (syncing && item.backupPath)) {
      if (!item.backupPath) {
        outcomes.push({ path: item.path, result: "refused", reason: "The original wasn't backed up" });
        continue;
      }
      try {
        await trash(item.path);
        await renameNoReplace(item.backupPath, item.path);
        outcomes.push({ path: item.path, result: "restored" });
      } catch (error) {
        outcomes.push({
          path: item.path,
          result: "refused",
          reason: `Couldn't restore ${basename(item.path)}: ${(error as Error).message}`,
        });
      }
      continue;
    }
    if (relocating || (syncing && item.originalPath)) {
      if (item.originalPath) {
        toRestore.push(item);
      } else {
        outcomes.push({ path: item.path, result: "refused", reason: "The original location wasn't recorded" });
      }
      continue;
    }
    await trash(item.path);
    outcomes.push({ path: item.path, result: "trashed" });
  }

  if (toRestore.length > 0) {
    // Two passes, so undoing a swap or a case-only rename works.
    const result = await relocateAll(toRestore.map((i) => ({ from: i.path, to: i.originalPath as string })));
    for (const r of result.done) {
      outcomes.push({ path: r.from, result: "restored" });
    }
    for (const f of result.failed) {
      const reason = f.reason.includes("already exists")
        ? `Something else is now at ${basename(f.relocation.to)}`
        : f.reason;
      outcomes.push({ path: f.relocation.from, result: "refused", reason });
    }
  }

  // Remove folders this operation created, deepest first, but only while they hold nothing of value.
  for (const folder of [...(op.createdFolders ?? [])].reverse()) {
    try {
      const entries = await readdir(folder);
      if (entries.every((e) => IGNORABLE_NAMES.has(e))) {
        for (const e of entries) await rm(join(folder, e), { force: true });
        await rmdir(folder);
      }
    } catch {
      // gone already, or not empty: leave it
    }
  }

  const done = outcomes.filter((o) => o.result === "trashed" || o.result === "restored").length;
  const gone = outcomes.filter((o) => o.result === "already-gone").length;
  const refused = outcomes.filter((o): o is Extract<ItemOutcome, { result: "refused" }> => o.result === "refused");

  let status: OperationStatus;
  if (refused.length === 0) {
    status = "undone";
  } else if (done > 0) {
    status = "partial";
  } else {
    status = "failed";
  }

  const count = (n: number) => (n === 1 ? basename(op.items[0].path) : `${n} items`);
  let summary: string;
  if (refused.length > 0) {
    summary =
      done > 0 ? `Undid ${done} of ${op.items.length}. ${refused[0].reason}` : `Not undone: ${refused[0].reason}`;
  } else if (done === 0 && gone > 0) {
    summary = "Nothing to undo: it was already removed";
  } else if (op.type === "edit") {
    summary = `Restored the original ${count(done)}`;
  } else if (op.type === "sync") {
    summary = `Undid the sync: ${count(done)} restored`;
  } else if (op.type === "metadata") {
    summary = `Restored the previous tags, dates or permissions of ${count(done)}`;
  } else if (relocating) {
    summary = `Moved ${count(done)} back`;
  } else {
    summary = `Moved ${count(done)} to the Trash`;
    if (op.items.some((i) => i.replacedPath)) {
      summary += " (the replaced file is still in the Trash)";
    }
  }
  return { status, outcomes, summary };
}
