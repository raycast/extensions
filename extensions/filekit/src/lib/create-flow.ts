import { Alert, type Application, confirmAlert, open, showHUD, showInFinder, trash } from "@raycast/api";
import { IMAGE_EXTENSIONS, TEXT_EXTENSIONS } from "./apps/catalog";
import { basename } from "node:path";
import {
  type ConflictDecision,
  type ConflictHandlers,
  type CreateResult,
  copyIntoExclusive,
  createFile,
  createFolder,
} from "./filesystem/create";
import { extensionOf } from "./filesystem/names";
import { fingerprint } from "./filesystem/stat";
import { createJournal } from "./operations/journal";
import type { Preferences } from "./prefs";
import { raycastStorage } from "./storage/kv";
import { createTypeUsageStore, pushRecent } from "./templates/usage";

/** Extensions whose default handler may run them. These are revealed, not opened, unless an editor is set. */
const RUNNABLE_EXTENSIONS = new Set([
  "sh",
  "bash",
  "zsh",
  "command",
  "tool",
  "scpt",
  "applescript",
  "workflow",
  "app",
  "terminal",
  "pkg",
  "dmg",
  "jar",
]);

async function askConflict(existingPath: string): Promise<ConflictDecision> {
  const name = basename(existingPath);
  const keepBoth = await confirmAlert({
    title: `“${name}” already exists`,
    message: "Keep both, or choose another option.",
    primaryAction: { title: "Keep Both" },
    dismissAction: { title: "Replace or Skip…" },
  });
  if (keepBoth) {
    return "keep-both";
  }
  const replace = await confirmAlert({
    title: `Replace “${name}”?`,
    message: "The existing item moves to the Trash.",
    primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Skip" },
  });
  return replace ? "replace" : "skip";
}

async function confirmReplace(existingPath: string): Promise<boolean> {
  return confirmAlert({
    title: `Replace “${basename(existingPath)}”?`,
    message: "The existing file moves to the Trash.",
    primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
    dismissAction: { title: "Keep Existing" },
  });
}

export function conflictHandlers(prefs: Preferences): ConflictHandlers {
  return {
    policy: prefs.conflictPolicy,
    ask: askConflict,
    confirmReplace: prefs.conflictPolicy === "replace" && prefs.confirmDestructive ? confirmReplace : undefined,
    trash: (path) => trash(path),
  };
}

export function journalFor(prefs: Preferences) {
  return createJournal(raycastStorage, { enabled: prefs.operationHistory, maxEntries: prefs.maxHistory });
}

export type CreateSpec =
  | { kind: "file"; dir: string; name: string; content?: string | Uint8Array; executable?: boolean }
  | { kind: "folder"; dir: string; name: string }
  | { kind: "copy"; dir: string; name: string; source: string; isDirectory: boolean };

export interface CreateOptions {
  templateId?: string;
  /** Created from clipboard content: never opened with an app that may run it. */
  fromClipboard?: boolean;
  /** Runs after the item exists and before it is journalled/opened (used to fill clipboard images). */
  fill?: (path: string) => Promise<void>;
}

/** The app chosen in preferences for this kind of file, if any: image editor, text editor, else code editor. */
export function appForFile(path: string, prefs: Preferences): Application | undefined {
  const ext = extensionOf(path);
  if (IMAGE_EXTENSIONS.has(ext)) return prefs.imageEditor;
  if (TEXT_EXTENSIONS.has(ext)) return prefs.textEditor ?? prefs.defaultEditor;
  return prefs.defaultEditor;
}

async function afterCreate(path: string, isFolder: boolean, prefs: Preferences, fromClipboard: boolean) {
  const action = prefs.afterCreate;
  if (action === "none") {
    return;
  }
  const wantsOpen = action === "open" || action === "both";
  const wantsReveal = action === "reveal" || action === "both";
  const runnable = RUNNABLE_EXTENSIONS.has(extensionOf(path));
  // Never hand a script or app-like file to its default handler: that could run it.
  // Clipboard-created files of these types are only ever revealed, even with an editor set.
  const safeToOpen = isFolder || !runnable || (appForFile(path, prefs) !== undefined && !fromClipboard);

  if (wantsReveal || (wantsOpen && !safeToOpen)) {
    await showInFinder(path);
  }
  if (wantsOpen && safeToOpen) {
    const app = isFolder ? undefined : appForFile(path, prefs);
    await (app ? open(path, app) : open(path));
  }
}

/** Creates the item, records it for Undo, remembers the template, runs the after-create action, and shows a HUD. */
export async function performCreate(
  spec: CreateSpec,
  prefs: Preferences,
  options: CreateOptions = {},
): Promise<CreateResult> {
  const handlers = conflictHandlers(prefs);
  let result: CreateResult;
  switch (spec.kind) {
    case "file":
      result = await createFile(
        { dir: spec.dir, name: spec.name, content: spec.content, executable: spec.executable },
        handlers,
      );
      break;
    case "folder":
      result = await createFolder(spec.dir, spec.name, handlers);
      break;
    case "copy":
      result = await copyIntoExclusive(spec.source, spec.isDirectory, spec.dir, spec.name, handlers);
      break;
  }

  if (result.status === "skipped") {
    await showHUD(`Skipped: “${basename(result.path)}” already exists`);
    return result;
  }

  if (options.fill) {
    try {
      await options.fill(result.path);
    } catch (error) {
      await trash(result.path).catch(() => undefined);
      throw error;
    }
  }

  const isFolder = spec.kind === "folder" || (spec.kind === "copy" && spec.isDirectory);
  const print = await fingerprint(result.path);
  if (print) {
    await journalFor(prefs).record({
      type: isFolder ? "create-folder" : "create-file",
      label: `Created ${basename(result.path)}`,
      items: [
        {
          path: result.path,
          fingerprint: print,
          ...(result.replacedPath ? { replacedPath: result.replacedPath } : {}),
        },
      ],
    });
  }
  if (options.templateId) {
    const id = options.templateId;
    await createTypeUsageStore(raycastStorage).update((usage) => pushRecent(usage, id));
  }

  await afterCreate(result.path, isFolder, prefs, options.fromClipboard ?? false);
  const suffix = result.renamed ? " (name was taken)" : result.replacedPath ? " (old one is in the Trash)" : "";
  await showHUD(`Created “${basename(result.path)}”${suffix}`);
  return result;
}
