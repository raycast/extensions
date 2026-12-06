import { open, showInFinder, showToast, Toast } from "@raycast/api";
import { basename } from "node:path";
import { conflictHandlers } from "../create-flow";
import { FileKitError, isFileKitError } from "../errors";
import { showFailure } from "../feedback";
import type { CreateResult } from "../filesystem/create";
import { fingerprint } from "../filesystem/stat";
import type { OperationItem } from "../operations/types";
import type { PdfContext, Passwords } from "../pdf/kit";
import type { Preferences } from "../prefs";
import { plural, recordOperation } from "./flows";
import { t } from "../i18n/strings";

export interface ProcessOutcome {
  results: CreateResult[];
  /** Shown under the success title, e.g. "2.4 MB → 0.9 MB". */
  message?: string;
}

/**
 * Runs a processing job (PDF, OCR, media) with a progress toast that can be cancelled, records what it created for Undo,
 * and offers to reveal or open the result. Returns the created paths.
 */
export async function runProcessTask(
  title: string,
  prefs: Preferences,
  work: (ctx: PdfContext) => Promise<ProcessOutcome | CreateResult | CreateResult[]>,
  passwords: Passwords = {},
): Promise<string[]> {
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `${title}…`,
    primaryAction: { title: t("action.cancel"), onAction: () => controller.abort() },
  });
  try {
    const raw = await work({
      handlers: conflictHandlers(prefs),
      passwords,
      signal: controller.signal,
      onProgress: (f) => {
        toast.message = `${Math.round(f * 100)}%`;
      },
    });
    const outcome: ProcessOutcome = Array.isArray(raw) ? { results: raw } : "results" in raw ? raw : { results: [raw] };
    const paths = outcome.results.flatMap((r) => (r.status === "created" ? [r.path] : []));
    const items: OperationItem[] = [];
    for (const path of paths) {
      const print = await fingerprint(path, { tree: true });
      if (print) items.push({ path, fingerprint: print });
    }
    await recordOperation(prefs, "process", `${title}: ${describe(paths)}`, items);
    const skipped = outcome.results.length - paths.length;
    if (paths.length === 0) {
      toast.style = Toast.Style.Success;
      toast.title = skipped > 0 ? t("task.skippedExisting") : t("task.nothingCreated");
      toast.message = undefined;
      toast.primaryAction = undefined;
      return [];
    }
    toast.style = Toast.Style.Success;
    toast.title = t("task.created", { what: describe(paths) });
    toast.message = outcome.message;
    toast.primaryAction = {
      title: t("action.showInFinder"),
      shortcut: { modifiers: ["cmd", "shift"], key: "f" },
      onAction: () => void showInFinder(paths[0]),
    };
    toast.secondaryAction = { title: t("action.open"), onAction: () => void open(paths[0]) };
    return paths;
  } catch (error) {
    await toast.hide();
    if (controller.signal.aborted || (isFileKitError(error) && error.code === "aborted")) {
      await showToast({ style: Toast.Style.Success, title: t("task.cancelled") });
      return [];
    }
    await showFailure(withPasswordHint(error), t("task.failed", { title }));
    return [];
  }
}

function describe(paths: string[]): string {
  return paths.length === 1 ? `“${basename(paths[0])}”` : plural(paths.length, "file");
}

function withPasswordHint(error: unknown): unknown {
  if (isFileKitError(error) && (error.code === "password-required" || error.code === "wrong-password")) {
    return new FileKitError(error.code, error.message, "Select the document in PDF Toolkit and choose Enter Password.");
  }
  return error;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
