import { showToast, Toast, confirmAlert, Alert } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { readZshrcFileRaw, writeZshrcFile, getZshrcPath } from "./zsh";
import { clearCache } from "./cache";
import { saveToHistory } from "./history";
import { computeContentRevision } from "./parse-zshrc";
import { scopedFailureMessage, ScopedTargetError, type EditItemConfig } from "./edit-item-write";
import { replaceFirstScoped, type ScopedCandidate } from "./scoped-replace";
import { log } from "../utils/logger";
import { getUserFriendlyErrorMessage, SaveCancelledError } from "../utils/errors";

/** Context handed to UI callers when delete requires disambiguation */
export interface DeleteDisambiguateContext {
  reason: "ambiguous" | "stale";
  candidates: readonly ScopedCandidate[];
  freshRevision: string;
}

/** Optional exact-target identity and disambiguation hook for `deleteItem` */
export interface DeleteItemOptions {
  /** Exact 1-based physical line number of the selected item */
  lineNumber?: number | undefined;
  /** Expected SHA-256 content revision when the item was loaded */
  expectedRevision?: string | undefined;
  /**
   * Invoked when the target is ambiguous or stale and live candidates exist on
   * disk, letting the caller push a disambiguation chooser instead of failing.
   */
  onDisambiguate?: ((context: DeleteDisambiguateContext) => void) | undefined;
  /** Suppress the failure toast when the caller handles error presentation (e.g. disambiguation chooser) */
  suppressErrorToast?: boolean | undefined;
}

/**
 * Delete an item from the zshrc file after user confirmation.
 *
 * Uses exact `(lineNumber, expectedRevision)` targeting when supplied so
 * same-section duplicates delete the selected row cleanly and stale revisions
 * abort without writing.
 *
 * @param key - The key (name/variable) of the item to delete
 * @param config - Configuration for the item type
 * @param skipConfirmation - Skip the confirmation dialog (default: false)
 * @param sectionLabel - Section the item was selected from; scopes deletion so
 *   duplicate definitions in other sections are not touched
 * @param sectionOccurrence - 0-based instance of `sectionLabel`
 * @param options - Optional exact line, expected revision, and disambiguation callback
 * @returns Promise that resolves to `true` when deleted, `false` when cancelled
 *   or handed off to disambiguation, or rejects on error
 */
export async function deleteItem(
  key: string,
  config: EditItemConfig,
  skipConfirmation = false,
  sectionLabel?: string,
  sectionOccurrence = 0,
  options?: DeleteItemOptions,
): Promise<boolean> {
  log.delete.info(`Delete requested for ${config.itemType} "${key}"`);

  // Show confirmation dialog unless skipped
  if (!skipConfirmation) {
    log.delete.debug("Showing confirmation dialog");
    const confirmed = await confirmAlert({
      title: `Delete ${config.itemTypeCapitalized}?`,
      message: `Are you sure you want to delete the ${config.itemType} "${key}"? You can undo this action using ⌘Z.`,
      primaryAction: {
        title: "Delete",
        style: Alert.ActionStyle.Destructive,
      },
      dismissAction: {
        title: "Cancel",
      },
    });

    if (!confirmed) {
      log.delete.info("Delete cancelled by user");
      return false; // User cancelled
    }
  }

  try {
    log.delete.debug("Reading current zshrc content");
    const zshrcContent = await readZshrcFileRaw();
    const pattern = config.generatePattern(key);
    const exactTarget =
      options?.lineNumber !== undefined || options?.expectedRevision !== undefined
        ? { lineNumber: options.lineNumber, expectedRevision: options.expectedRevision }
        : undefined;

    const {
      content: updatedContent,
      found,
      reason,
      candidates,
      currentRevision,
    } = replaceFirstScoped(
      zshrcContent,
      sectionLabel,
      pattern,
      () => "",
      (line) => config.matchesDisplayLine(line, key),
      sectionOccurrence,
      exactTarget,
    );

    if (!found) {
      if (
        (reason === "ambiguous" || reason === "stale") &&
        options?.onDisambiguate &&
        candidates &&
        candidates.length > 0 &&
        currentRevision
      ) {
        log.delete.info(`Delete for ${config.itemType} "${key}" requires disambiguation (${reason})`);
        options.onDisambiguate({ reason, candidates, freshRevision: currentRevision });
        return false;
      }

      const message = scopedFailureMessage(reason, config.itemTypeCapitalized, key);
      log.delete.error(message);
      throw new ScopedTargetError(reason, message, candidates, currentRevision);
    }

    log.delete.debug(`Found ${config.itemType} "${key}", proceeding with deletion`);

    log.delete.debug("Writing updated content");
    await writeZshrcFile(updatedContent, { expectedRevision: computeContentRevision(zshrcContent) });
    clearCache(getZshrcPath());

    log.delete.debug("Verifying write");
    const verify = await readZshrcFileRaw();
    if (verify !== updatedContent) {
      log.delete.error("Write verification failed: content mismatch");
      throw new Error("Write verification failed: content mismatch after delete");
    }

    // Record history only after the write is verified, with the pre-delete
    // snapshot as the undo target — recording earlier risks a restore point
    // for a delete that never happened
    log.delete.debug("Saving pre-delete snapshot to history");
    await saveToHistory(`Delete ${config.itemType} "${key}"`, zshrcContent);

    log.delete.info(`Successfully deleted ${config.itemType} "${key}"`);

    await showToast({
      style: Toast.Style.Success,
      title: `${config.itemTypeCapitalized} Deleted`,
      message: `Deleted ${config.itemType} "${key}"`,
    });
    return true;
  } catch (error) {
    if (error instanceof SaveCancelledError) {
      throw error;
    }
    // Log only the sanitized message — never the raw error object, which may
    // carry `ScopedTargetError.candidates` containing unmasked file lines.
    log.delete.error(
      `Failed to delete ${config.itemType} "${key}": ${error instanceof Error ? error.message : String(error)}`,
    );
    if (!options?.suppressErrorToast) {
      const message =
        error instanceof Error ? getUserFriendlyErrorMessage(error) : `Failed to delete ${config.itemType}`;
      await showFailureToast(error, {
        title: "Error",
        message,
      });
    }
    throw error;
  }
}
