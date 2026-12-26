import { showHUD, showToast, Toast } from "@raycast/api";
import { basename } from "node:path";
import { compressItems, extractArchive } from "../archive/archive";
import { DEFAULT_LIMITS } from "../archive/entries";
import { archiveKind } from "../archive/tar";
import { conflictHandlers } from "../create-flow";
import { FileKitError } from "../errors";
import { fingerprint } from "../filesystem/stat";
import type { Preferences } from "../prefs";
import { itemsLabel, plural, recordOperation } from "./flows";

/** An animated toast with a Cancel button wired to an AbortController. */
export async function cancellableToast(title: string) {
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title,
    primaryAction: { title: "Cancel", onAction: () => controller.abort() },
  });
  return { toast, signal: controller.signal };
}

export async function compressSelection(paths: string[], prefs: Preferences) {
  const { toast, signal } = await cancellableToast(`Zipping ${itemsLabel(paths)}…`);
  try {
    const result = await compressItems(paths, conflictHandlers(prefs), { signal });
    await toast.hide();
    if (result.status === "skipped") {
      await showHUD(`Skipped: “${basename(result.path)}” already exists`);
      return;
    }
    const print = await fingerprint(result.path);
    if (print) {
      await recordOperation(prefs, "compress", `Created ${basename(result.path)}`, [
        { path: result.path, fingerprint: print },
      ]);
    }
    await showHUD(`Created “${basename(result.path)}”`);
  } catch (error) {
    await toast.hide();
    throw error;
  }
}

export function isArchive(path: string): boolean {
  return archiveKind(basename(path)) !== undefined;
}

export async function extractSelection(paths: string[], prefs: Preferences) {
  const archives = paths.filter(isArchive);
  if (archives.length === 0) {
    throw new FileKitError(
      "not-supported",
      "Select a .zip or .tar archive",
      "Supported: zip, tar, tar.gz, tgz, tar.bz2, tar.xz.",
    );
  }
  const limits = { ...DEFAULT_LIMITS, maxTotalBytes: prefs.maxExtractBytes };
  const extracted: string[] = [];
  let removedLinks = 0;
  const failures: string[] = [];
  for (const archive of archives) {
    const { toast, signal } = await cancellableToast(`Extracting ${basename(archive)}…`);
    try {
      const result = await extractArchive(archive, conflictHandlers(prefs), limits, { signal });
      extracted.push(result.path);
      removedLinks += result.removedLinks;
      const print = await fingerprint(result.path, { tree: true });
      if (print) {
        await recordOperation(prefs, "extract", `Extracted ${basename(archive)}`, [
          { path: result.path, fingerprint: print },
        ]);
      }
    } catch (error) {
      if (archives.length === 1) {
        await toast.hide();
        throw error;
      }
      failures.push(`${basename(archive)}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await toast.hide();
    }
  }
  if (extracted.length === 0) {
    throw new FileKitError("unknown", "Nothing was extracted", failures[0]);
  }
  let title =
    extracted.length === 1
      ? `Extracted to “${basename(extracted[0])}”`
      : `Extracted ${plural(extracted.length, "archive")}`;
  if (removedLinks > 0) {
    title += ` (removed ${plural(removedLinks, "link")} pointing outside)`;
  }
  if (failures.length > 0) {
    title += `, ${failures.length} failed`;
  }
  await showHUD(title);
}
