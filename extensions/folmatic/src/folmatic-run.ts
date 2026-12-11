import {
  Clipboard,
  closeMainWindow,
  getFrontmostApplication,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { downloadsFolder, recentDownloads } from "./downloads";
import { FOLMATIC, cdCommand, runInITerm } from "./launchers";
import { expandTilde, tildify } from "./paths";
import {
  OpenTarget,
  addFavorite,
  currentFolder,
  isDirectory,
  openInFolmatic,
  revealInFolmatic,
  runFolmaticCommand,
  showInFolmatic,
} from "./folmatic";

/* The Folmatic hub's action features: everything that needs no list. */

/** Absolute path for typed text; relative paths are resolved in Folmatic's current folder. */
export function resolveTyped(typed: string): string {
  const expanded = expandTilde(typed.trim());
  return isAbsolute(expanded)
    ? resolve(expanded)
    : resolve(currentFolder() ?? homedir(), expanded);
}

async function fail(title: string, message?: string) {
  await showToast({ style: Toast.Style.Failure, title, message });
}

const noCurrentFolder = () => showHUD("Folmatic has no current folder yet");

/** A path copied as text (`~/x`, `/x`, `file://…`) or as a file. */
async function clipboardPath(): Promise<string | undefined> {
  const { text, file } = await Clipboard.read();
  for (const candidate of [file, text?.trim().split("\n")[0]?.trim()]) {
    if (!candidate) continue;
    try {
      const path = candidate.startsWith("file://")
        ? fileURLToPath(candidate)
        : expandTilde(candidate);
      if (path.startsWith("/") && existsSync(path)) return path;
    } catch {
      // Not a usable file URL; try the next candidate.
    }
  }
  return undefined;
}

/**
 * Opens a typed path (folders open, files are revealed). With no path, uses a
 * path on the clipboard, else just brings Folmatic forward.
 */
export async function openTyped(typed = "", target: OpenTarget = "front") {
  if (typed.trim()) {
    const path = resolveTyped(typed);
    if (!existsSync(path)) return fail("No such file or folder", path);
    return showInFolmatic(path, target);
  }
  const fromClipboard = await clipboardPath();
  if (fromClipboard) return showInFolmatic(fromClipboard, target);
  return runFolmaticCommand("app.activate");
}

export async function revealTyped(typed: string) {
  const path = resolveTyped(typed);
  if (!existsSync(path)) return fail("No such file or folder", path);
  return revealInFolmatic(path);
}

/** Searches `root` (default: Folmatic's current folder) and its subfolders. */
export function searchInFolmatic(query: string, root?: string) {
  return openInFolmatic("search", {
    root: root?.trim() ? resolveTyped(root) : (currentFolder() ?? "~"),
    q: query,
  });
}

export function advancedSearch(root?: string) {
  return openInFolmatic("advanced-search", {
    root: root?.trim() ? resolveTyped(root) : currentFolder(),
  });
}

/** Folmatic's configured terminal at `path` (default: its current folder). */
export function openTerminal(path?: string) {
  return openInFolmatic("terminal", {
    path: path?.trim() ? resolveTyped(path) : currentFolder(),
  });
}

/** A new iTerm tab at `path` (default: Folmatic's current folder). */
export async function openITerm(path?: string) {
  const folder = path?.trim() ? resolveTyped(path) : currentFolder();
  if (!folder) return noCurrentFolder();
  if (!isDirectory(folder)) return fail("Not a folder", tildify(folder));
  return runInITerm(cdCommand(folder));
}

export async function copyCurrentFolder() {
  const path = currentFolder();
  if (!path) return noCurrentFolder();
  await Clipboard.copy(path);
  await showHUD(`Copied ${tildify(path)}`);
}

export async function revealLatestDownload() {
  let latest;
  try {
    [latest] = recentDownloads(1);
  } catch (error) {
    return showFailureToast(error, {
      title: `Couldn't read ${tildify(downloadsFolder())}`,
    });
  }
  if (!latest) return showHUD(`Nothing in ${tildify(downloadsFolder())}`);
  return revealInFolmatic(latest.path);
}

/** Adds a folder (default: Folmatic's current folder) to favorites.yaml. */
export async function addFavoriteFolder(
  typedPath?: string,
  typedName?: string,
  typedGroup?: string,
) {
  const path = typedPath?.trim() ? resolveTyped(typedPath) : currentFolder();
  if (!path || !isDirectory(path)) {
    return fail(
      path ? "Not a folder" : "Folmatic has no current folder yet",
      path ? tildify(path) : "Type a folder path instead.",
    );
  }
  const name = typedName?.trim() || basename(path) || path;
  const group = typedGroup?.trim() || undefined;
  try {
    const result = addFavorite({ name, path, group });
    if (result === "added")
      return showHUD(`Added “${name}” to Folmatic favorites`);
    return fail(
      result === "duplicate-path"
        ? `${tildify(path)} is already a favorite`
        : `A favorite named “${name}” already exists`,
      result === "duplicate-name" ? "Pass a different name." : undefined,
    );
  } catch (error) {
    return showFailureToast(error, { title: "Couldn't update favorites.yaml" });
  }
}

/*
 * Reads the document behind the front app's main window (its AXDocument
 * attribute, the file shown in the title bar's proxy icon). Finder has no
 * AXDocument, so its first selected item (or open folder) is used instead.
 */
const DOCUMENT_SCRIPT = `
on run argv
  set bundleId to item 1 of argv
  if bundleId is "com.apple.finder" then
    tell application "Finder"
      set sel to selection
      if (count of sel) > 0 then return POSIX path of ((item 1 of sel) as alias)
      try
        return POSIX path of (target of front Finder window as alias)
      end try
    end tell
    return ""
  end if
  tell application "System Events"
    set procs to application processes whose bundle identifier is bundleId
    if procs is {} then return ""
    set proc to item 1 of procs
    set wins to every window of proc
    repeat with i from 1 to count of wins
      try
        if (get value of attribute "AXMain" of item i of wins) is true then
          set doc to (get value of attribute "AXDocument" of item i of wins)
          if doc is not missing value and doc is not "" then return doc as text
        end if
      end try
    end repeat
    try
      set doc to (get value of attribute "AXDocument" of window 1 of proc)
      if doc is not missing value and doc is not "" then return doc as text
    end try
  end tell
  return ""
end run
`;

function documentPath(document: string): string | undefined {
  const value = document.trim();
  if (!value) return undefined;
  try {
    const path = value.startsWith("file://") ? fileURLToPath(value) : value;
    return path.startsWith("/") && existsSync(path) ? path : undefined;
  } catch {
    return undefined;
  }
}

/** Shows the frontmost app's open document selected in Folmatic. */
export async function revealFrontmostDocument() {
  let app;
  try {
    app = await getFrontmostApplication();
  } catch (error) {
    return showFailureToast(error, { title: "Couldn't find the front app" });
  }
  if (app.bundleId === FOLMATIC) return closeMainWindow();

  let document = "";
  try {
    document = await runAppleScript(DOCUMENT_SCRIPT, [app.bundleId ?? ""], {
      timeout: 5000,
    });
  } catch (error) {
    return showFailureToast(error, {
      title: "Couldn't read the front window",
      message:
        "Allow Raycast under System Settings → Privacy & Security → Accessibility.",
    });
  }

  const path = documentPath(document);
  if (!path)
    return fail(
      `${app.name} has no document open`,
      "Its front window doesn't report a file.",
    );
  return revealInFolmatic(path);
}
