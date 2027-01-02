import {
  Clipboard,
  Toast,
  environment,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { useEffect, useRef } from "react";
import { FolnaroError } from "./errors";
import { FolnaroApi } from "./folnaro";
import { BUNDLE_ID, locateHelper } from "./locate";
import { McpClient } from "./mcp-client";
import { describeError, errorHud } from "./presentation";
import { RestartingClient } from "./restarting-client";
import { t } from "./text";

/** Folnaro on the Mac App Store; the product page id is set once the app is listed. */
export const APP_STORE_SEARCH_URL = "macappstore://search.itunes.apple.com/WebObjects/MZSearch.woa/wa/search?q=Folnaro";

function spotlightApps(): string[] {
  try {
    return execFileSync("/usr/bin/mdfind", [`kMDItemCFBundleIdentifier == '${BUNDLE_ID}'`], {
      encoding: "utf8",
      timeout: 2000,
    })
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * A client for one command invocation. The helper is located and started on the first call, so a
 * command that only shows cached data never spawns it. A failure there rejects that call as a
 * `FolnaroError`; a failed lookup also rejects the next ones until the person tries again.
 */
export function createFolnaro(): FolnaroApi {
  const client = new RestartingClient(() => {
    const preferences = getPreferenceValues<Preferences>();
    const helper = locateHelper({ overridePath: preferences.helperPath, spotlightPaths: spotlightApps });
    return new McpClient({
      command: helper.command,
      args: helper.args,
      env: { FOLNARO_LANGUAGE: "en" },
      clientName: "raycast",
      clientVersion: "1.0.0",
    });
  });
  return new FolnaroApi(client);
}

/**
 * One helper process for the lifetime of a view command, closed when the command closes.
 *
 * React's development mode (`ray develop`) mounts every component, unmounts it and mounts it again
 * with the same refs. Closing the client in that first cleanup would leave the view with a closed
 * client ("Folnaro stopped answering"), so the cleanup only schedules the close and a mount that
 * follows cancels it.
 */
export function useFolnaro(): FolnaroApi {
  const ref = useRef<FolnaroApi | null>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  if (!ref.current) ref.current = createFolnaro();
  useEffect(() => {
    clearTimeout(closing.current);
    closing.current = undefined;
    return () => {
      closing.current = setTimeout(() => ref.current?.client.close(), 0);
    };
  }, []);
  return ref.current;
}

/** Runs `body` with a fresh helper and always ends it (no-view and menu bar commands). */
export async function withFolnaro<T>(body: (api: FolnaroApi) => Promise<T>): Promise<T> {
  const api = createFolnaro();
  try {
    return await body(api);
  } finally {
    api.client.close();
  }
}

/** `open` names the LaunchServices lookup when no app has the bundle ID; people get the known cause instead. */
export function describeOpenError(error: Error): Error {
  return error.message.includes("LSCopyApplicationURLsForBundleIdentifier")
    ? new FolnaroError("appNotInstalled", error.message)
    : error;
}

export function openFolnaro(url?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/open", url ? ["-b", BUNDLE_ID, url] : ["-b", BUNDLE_ID], (error) =>
      error ? reject(describeOpenError(error)) : resolve(),
    );
  });
}

/** A calm failure toast with the next step as its action. */
export async function showError(error: unknown): Promise<Toast> {
  const presentation = describeError(error);
  const options: Toast.Options = {
    style: Toast.Style.Failure,
    title: presentation.title,
    message: presentation.message,
  };
  if (presentation.offerAppStore) {
    options.primaryAction = { title: t("action.openAppStore"), onAction: () => open(APP_STORE_SEARCH_URL) };
    options.secondaryAction = {
      title: t("action.openExtensionPreferences"),
      onAction: () => openExtensionPreferences(),
    };
  } else if (presentation.offerOpenFolnaro) {
    options.primaryAction = { title: t("action.openFolnaro"), onAction: () => openFolnaro().catch(() => undefined) };
  }
  if (!options.secondaryAction && presentation.message) {
    const details = presentation.message;
    options.secondaryAction = { title: t("action.copyErrorDetails"), onAction: () => Clipboard.copy(details) };
  }
  return showToast(options);
}

/** The same for an action in the menu bar, which has no window for a toast. */
export function showErrorHud(error: unknown): Promise<void> {
  return showHUD(errorHud(error));
}

/** How long a saved PDF is left alone: `open` and Quick Look return before the viewer has read the file. */
const PDF_KEEP_MS = 60_000;

/**
 * Writes a document's PDF to a folder of its own in the extension's support folder and returns its path.
 * PDFs saved more than a minute ago are removed; a newer one may belong to a preview that is still opening.
 */
export async function savePdf(api: FolnaroApi, documentId: string): Promise<string> {
  const { meta, bytes } = await api.documentPdf(documentId);
  const folder = join(environment.supportPath, "pdf");
  mkdirSync(folder, { recursive: true });
  for (const name of readdirSync(folder)) {
    const entry = join(folder, name);
    const saved = statSync(entry, { throwIfNoEntry: false })?.mtimeMs;
    if (saved !== undefined && Date.now() - saved > PDF_KEEP_MS) rmSync(entry, { recursive: true, force: true });
  }
  const path = join(mkdtempSync(join(folder, "preview-")), basename(meta.file_name || `${documentId}.pdf`));
  writeFileSync(path, bytes);
  return path;
}

/** Shows a file in Quick Look, like ⌘Y in Finder. */
export function quickLook(path: string): void {
  const child = execFile("/usr/bin/qlmanage", ["-p", path], () => undefined);
  child.unref();
}
