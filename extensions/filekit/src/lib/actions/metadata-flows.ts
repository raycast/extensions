import { showHUD } from "@raycast/api";
import { lstat } from "node:fs/promises";
import { basename } from "node:path";
import { conflictHandlers } from "../create-flow";
import { FileKitError } from "../errors";
import { fingerprint } from "../filesystem/stat";
import { makeAlias, makeSymlink, readComment, setDates, writeComment } from "../macos/metadata";
import { applyTagChange, readTags, type TagChange, writeTags } from "../macos/tags";
import type { OperationItem } from "../operations/types";
import type { Preferences } from "../prefs";
import { createVersionedStore } from "../storage/versioned";
import { recentTagsSpec } from "../macos/tags";
import { raycastStorage } from "../storage/kv";
import { itemsLabel, recordOperation } from "./flows";

export { recentTagsSpec };

export const recentTags = () => createVersionedStore(raycastStorage, recentTagsSpec);

/** Adds, removes or replaces Finder tags on every path, recorded so Undo restores the old tags. */
export async function changeTags(paths: string[], change: TagChange, prefs: Preferences) {
  const current = await readTags(paths);
  const plan: Record<string, string[]> = {};
  const items: OperationItem[] = [];
  for (const p of paths) {
    const next = applyTagChange(current[p] ?? [], change);
    if (JSON.stringify(next) === JSON.stringify(current[p] ?? [])) continue;
    plan[p] = next;
  }
  const failed = await writeTags(plan);
  for (const p of Object.keys(plan)) {
    if (failed.includes(p)) continue;
    const print = await fingerprint(p);
    if (print) items.push({ path: p, fingerprint: print, previous: { tags: current[p] ?? [] } });
  }
  const used = [...(change.add ?? []), ...(change.replace ?? [])];
  if (used.length) await recentTags().update((r) => [...new Set([...used, ...r])].slice(0, 30));
  const verb = change.remove
    ? `Removed ${change.remove.join(", ")} from`
    : change.replace
      ? "Retagged"
      : `Tagged ${(change.add ?? []).join(", ")}:`;
  await recordOperation(prefs, "metadata", `${verb} ${itemsLabel(Object.keys(plan))}`, items);
  if (failed.length) throw new FileKitError("command-failed", `Couldn't change tags on ${itemsLabel(failed)}`);
  await showHUD(Object.keys(plan).length ? `${verb} ${itemsLabel(Object.keys(plan))}` : "Tags already like that");
}

export async function changeDates(
  paths: string[],
  dates: { modifiedMs?: number; createdMs?: number },
  prefs: Preferences,
) {
  const items: OperationItem[] = [];
  for (const p of paths) {
    const s = await lstat(p);
    await setDates(p, dates);
    const print = await fingerprint(p);
    if (print)
      items.push({
        path: p,
        fingerprint: print,
        previous: {
          ...(dates.modifiedMs !== undefined ? { modifiedMs: s.mtimeMs } : {}),
          ...(dates.createdMs !== undefined ? { createdMs: s.birthtimeMs } : {}),
        },
      });
  }
  await recordOperation(prefs, "metadata", `Changed dates of ${itemsLabel(paths)}`, items);
  await showHUD(`Changed dates of ${itemsLabel(paths)}`);
}

export async function changeComment(path: string, comment: string, prefs: Preferences) {
  const before = await readComment(path);
  await writeComment(path, comment);
  const print = await fingerprint(path);
  if (print)
    await recordOperation(prefs, "metadata", `Commented ${basename(path)}`, [
      { path, fingerprint: print, previous: { comment: before } },
    ]);
  await showHUD(comment ? `Saved the comment on “${basename(path)}”` : `Cleared the comment on “${basename(path)}”`);
}

export async function createLinks(paths: string[], kind: "alias" | "symlink", prefs: Preferences) {
  const items: OperationItem[] = [];
  for (const p of paths) {
    const created = kind === "alias" ? await makeAlias(p) : (await makeSymlink(p, conflictHandlers(prefs))).path;
    const print = await fingerprint(created);
    if (print) items.push({ path: created, fingerprint: print });
  }
  await recordOperation(
    prefs,
    "create-file",
    `Made ${kind === "alias" ? "aliases" : "symbolic links"} for ${itemsLabel(paths)}`,
    items,
  );
  await showHUD(
    `Made ${items.length === 1 ? `“${basename(items[0].path)}”` : `${items.length} ${kind === "alias" ? "aliases" : "links"}`}`,
  );
}

export function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}
