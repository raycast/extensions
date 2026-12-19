import { Alert, confirmAlert, showHUD, showToast, Toast, trash } from "@raycast/api";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { formatBytes } from "../archive/entries";
import { FileKitError } from "../errors";
import { SELECT_IN_FINDER_SCRIPT } from "../finder/working-folder";
import { ensureFolder, executeMoves, planIntoFolder } from "../organize/execute";
import { createLastRuleStore } from "../organize/rules";
import type { OrganizePlanEntry } from "../organize/types";
import type { Preferences } from "../prefs";
import { runAppleScript } from "../shell/run";
import { raycastStorage } from "../storage/kv";
import { itemsLabel, plural } from "./flows";
import { journalFor } from "../create-flow";

export function reviewFolder(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return join(homedir(), "FileKit Review", `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
}

/** Applies an organize plan, records it for Undo, and remembers the rule for this folder. */
export async function applyOrganize(
  root: string,
  plan: OrganizePlanEntry[],
  label: string,
  prefs: Preferences,
  ruleId?: string,
) {
  const moving = plan.filter((p) => p.status === "move" || p.status === "rename");
  if (moving.length === 0) {
    await showHUD("Nothing to organize");
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: `Organizing ${plural(moving.length, "item")}…` });
  const run = await executeMoves(root, plan);
  await journalFor(prefs).record({ type: "organize", label, items: run.items, createdFolders: run.createdFolders });
  if (ruleId) {
    await createLastRuleStore(raycastStorage).update((m) => ({ ...m, [root]: ruleId }));
  }
  await toast.hide();
  if (run.failed.length > 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Organized ${run.items.length} of ${moving.length}`,
      message: run.failed[0].reason,
    });
    return;
  }
  await showHUD(`Organized ${plural(run.items.length, "item")} in ${basename(root)}. Undo restores everything`);
}

export type RemoveMode = "trash" | "review";

/**
 * Removes items after an explicit confirmation. "trash" uses the macOS Trash (restore from Finder);
 * "review" moves them to ~/FileKit Review/<date>, which FileKit can undo.
 */
export async function removeItems(
  paths: string[],
  mode: RemoveMode,
  prefs: Preferences,
  bytes?: number,
): Promise<boolean> {
  if (paths.length === 0) return false;
  const size = bytes !== undefined ? ` (${formatBytes(bytes)})` : "";
  const ok = await confirmAlert(
    mode === "trash"
      ? {
          title: `Move ${itemsLabel(paths)} to the Trash?`,
          message: `${plural(paths.length, "item")}${size}. You can put them back from the Trash in Finder; FileKit's Undo can't.`,
          primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
        }
      : {
          title: `Move ${itemsLabel(paths)} to the Review folder?`,
          message: `${plural(paths.length, "item")}${size} go to ~/FileKit Review. Undo puts them back.`,
          primaryAction: { title: "Move to Review" },
        },
  );
  if (!ok) return false;
  if (mode === "trash") {
    await trash(paths);
    await showHUD(`Moved ${itemsLabel(paths)} to the Trash`);
    return true;
  }
  const dir = reviewFolder();
  const created = await ensureFolder(dir, homedir());
  const plan = await planIntoFolder(paths, dir);
  const run = await executeMoves(dir, plan);
  await journalFor(prefs).record({
    type: "organize",
    label: `Moved ${itemsLabel(paths)} to Review`,
    items: run.items,
    createdFolders: [...created, ...run.createdFolders],
  });
  if (run.failed.length > 0 && run.items.length === 0) {
    throw new FileKitError("command-failed", "Nothing was moved", run.failed[0].reason);
  }
  await showHUD(
    `Moved ${plural(run.items.length, "item")} to FileKit Review${run.failed.length ? `, ${run.failed.length} failed` : ""}`,
  );
  return true;
}

/** Selects the paths in Finder, so any Finder or FileKit command can act on them next. */
export async function selectInFinder(paths: string[]) {
  const capped = paths.slice(0, 500);
  const count = await runAppleScript(SELECT_IN_FINDER_SCRIPT, capped, { timeoutMs: 20_000 });
  await showHUD(
    `Selected ${count} item${count === "1" ? "" : "s"} in Finder${paths.length > 500 ? " (first 500)" : ""}`,
  );
}
