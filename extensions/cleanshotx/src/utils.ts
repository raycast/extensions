import {
  Clipboard,
  closeMainWindow,
  getFrontmostApplication,
  getSelectedFinderItems,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { runAppleScript, showFailureToast } from "@raycast/utils";
import { existsSync } from "fs";
import { homedir } from "os";
import { basename, extname } from "path";
import { fileURLToPath } from "url";

type Params = Record<string, string | undefined>;

export function cleanshotURL(command: string, params: Params = {}): string {
  const query = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return `cleanshot://${command}${query ? `?${query}` : ""}`;
}

export async function launchCleanShot(command: string, params?: Params) {
  await closeMainWindow();
  await open(cleanshotURL(command, params));
}

const IMAGES = ["png", "jpg", "jpeg", "heic", "heif", "webp"];
const VIDEOS = ["mp4", "mov", "m4v"];
const PROJECTS = ["cleanshot", "cleanshotvideo"];

/** What each command opens. CleanShot silently ignores anything else. */
const ACCEPTED_EXTENSIONS = {
  annotate: [...IMAGES, ...VIDEOS, ...PROJECTS],
  pin: [...IMAGES, "tif", "tiff", "bmp", "gif"],
  "add-quick-access-overlay": [...IMAGES, ...VIDEOS, ...PROJECTS, "tif", "tiff", "bmp"],
};

/**
 * Opens a file-taking CleanShot command for the typed path, or else the file manager's selection. With neither,
 * `onMissing` decides: "ask" opens the bare command (CleanShot then asks for a file), "fail" shows why no file was found.
 */
export async function launchCleanShotForFiles(
  command: keyof typeof ACCEPTED_EXTENSIONS,
  typedPath: string | undefined,
  onMissing: "ask" | "fail",
) {
  const url = command === "annotate" ? "open-annotate" : command;
  const isAccepted = (filepath: string) =>
    ACCEPTED_EXTENSIONS[command].includes(extname(filepath).slice(1).toLowerCase());
  const typed = typedPath?.trim();
  let filepaths: string[];
  let skipped: string[] = [];

  if (typed) {
    const filepath = findTypedFile(typed);
    if (!filepath) return showFailure("File not found", typed);
    if (!isAccepted(filepath)) return showFailure("CleanShot X can't open this file here", basename(filepath));
    filepaths = [filepath];
  } else {
    const selection = await getSelectedFiles();
    filepaths = selection.filepaths.filter(isAccepted);
    skipped = selection.filepaths.filter((filepath) => !isAccepted(filepath));
    if (filepaths.length === 0) {
      if (onMissing === "ask") return launchCleanShot(url);
      if (skipped.length > 0) return showSkipped(skipped);
      return showFailure("No file selected", selection.error ?? "Provide a file path or select an image in Finder");
    }
  }

  await closeMainWindow();
  await Promise.all(filepaths.map((filepath) => open(cleanshotURL(url, { filepath }))));
  if (skipped.length > 0) await showSkipped(skipped);
}

function showSkipped(skipped: string[]) {
  return showFailure(
    `Skipped ${skipped.length} unsupported ${skipped.length === 1 ? "file" : "files"}`,
    skipped.map((filepath) => basename(filepath)).join(", "),
  );
}

/** Accepts a plain path, a `~` path, a `file://` URL, or a percent-encoded path. */
function findTypedFile(typed: string): string | undefined {
  const candidates = [typed.replace(/^~(?=\/)/, homedir())];
  try {
    candidates.push(typed.startsWith("file:") ? fileURLToPath(typed) : decodeURIComponent(candidates[0]));
  } catch {
    // Not valid percent-encoding, so the path as typed is the only candidate.
  }
  return candidates.find((candidate) => existsSync(candidate));
}

const BLOOM_SELECTION_SCRIPT = `
tell application id "com.asiafu.Bloom" to set picked to selection
set output to ""
repeat with pickedFile in picked
  set output to output & POSIX path of pickedFile & linefeed
end repeat
return output
`;

/**
 * Reads the selection of the file manager in front: Finder, or Bloom, which can replace it. Raycast's own API only
 * knows Finder, and returns its last selection even when another app is in front.
 */
async function getSelectedFiles(): Promise<{ filepaths: string[]; error?: string }> {
  try {
    const { bundleId } = await getFrontmostApplication();
    if (bundleId === "com.asiafu.Bloom") {
      const output = await runAppleScript(BLOOM_SELECTION_SCRIPT);
      // Every path starts with "/", so a line break inside a file name does not split it.
      return {
        filepaths: output
          .trimEnd()
          .split(/\n(?=\/)/)
          .filter(Boolean),
      };
    }
    if (bundleId !== "com.apple.finder") return { filepaths: [] };
    const items = await getSelectedFinderItems();
    return { filepaths: items.map((item) => item.path) };
  } catch (error) {
    return { filepaths: [], error: getErrorMessage(error) };
  }
}

/** CleanShot numbers displays from 1, the main display. */
export function cleanshotDisplay(displayIndex: number): string {
  return String(displayIndex + 1);
}

export function isValidCleanShotDisplay(display: string): boolean {
  return /^[1-9][0-9]*$/.test(display);
}

export async function showFailure(title: string, message?: string) {
  const errorText = message ? `${title}: ${message}` : title;
  return showToast({
    style: Toast.Style.Failure,
    title,
    message,
    primaryAction: copyErrorAction(errorText),
  });
}

/** For caught errors: keeps Raycast's own "Report Error" as the second action. */
export async function showError(title: string, error: unknown) {
  const message = getErrorMessage(error);
  return showFailureToast(error, { title, message, primaryAction: copyErrorAction(`${title}: ${message}`) });
}

export function copyErrorAction(errorText: string): Toast.ActionOptions {
  return { title: "Copy Error", onAction: () => Clipboard.copy(errorText) };
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "reason" in error) return getErrorMessage(error.reason);
  return String(error);
}

const COPY_FILES_SCRIPT = `
ObjC.import("AppKit");
function run(argv) {
  const pasteboard = $.NSPasteboard.generalPasteboard;
  pasteboard.clearContents;
  const urls = $.NSMutableArray.alloc.init;
  argv.forEach(function (path) { urls.addObject($.NSURL.fileURLWithPath(path)); });
  if (!pasteboard.writeObjects(urls)) throw new Error("Could not write to the clipboard");
}
`;

/**
 * Puts several files on the clipboard at once, which Raycast's Clipboard API cannot do.
 * The paths travel as arguments rather than being interpolated into the script, so any
 * character in a file name is safe.
 */
export async function copyFilesToClipboard(paths: string[]): Promise<void> {
  await runAppleScript(COPY_FILES_SCRIPT, paths, { language: "JavaScript" });
}
