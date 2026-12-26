import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve, sep } from "node:path";
import { errnoCode, FileKitError } from "../errors";

export type TargetFolder =
  | { kind: "finder"; path: string }
  | { kind: "fallback"; path: string; reason: "no-window" | "special-location" }
  | { kind: "chosen"; path: string };

export const AUTOMATION_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

/**
 * Returns the POSIX path of the front Finder window, "" when no window is open, or
 * "::special::" when the window shows something without a folder (Recents, AirDrop, a search).
 */
export const FRONT_WINDOW_SCRIPT = `tell application "Finder"
  if (count of Finder windows) = 0 then return ""
  try
    return POSIX path of (target of front Finder window as alias)
  on error
    return "::special::"
  end try
end tell`;

export function expandHome(path: string, home: string = homedir()): string {
  if (path === "~") {
    return home;
  }
  if (path.startsWith("~/")) {
    return join(home, path.slice(2));
  }
  return path;
}

export function defaultFolderFromPref(pref: string | undefined, home: string = homedir()): string {
  const trimmed = pref?.trim();
  return trimmed ? resolve(expandHome(trimmed, home)) : join(home, "Desktop");
}

export function isPermissionError(message: string): boolean {
  return /-1743|not authori[sz]ed|not allowed to send apple ?events/i.test(message);
}

/** Checks that `path` is an existing, writable folder and explains what's wrong otherwise. */
export async function assertWritableFolder(path: string): Promise<void> {
  const volume = /^\/Volumes\/[^/]+/.exec(path)?.[0];
  try {
    const info = await stat(path);
    if (!info.isDirectory()) {
      throw new FileKitError("folder-missing", `${path} isn't a folder`);
    }
  } catch (error) {
    if (error instanceof FileKitError) {
      throw error;
    }
    if (volume && path !== volume) {
      const volumeThere = await stat(volume).then(
        () => true,
        () => false,
      );
      if (!volumeThere) {
        throw new FileKitError(
          "volume-unavailable",
          `${volume.slice(9)} isn't connected`,
          "Reconnect the disk and try again.",
        );
      }
    }
    if (errnoCode(error) === "ENOENT") {
      throw new FileKitError("folder-missing", `${path} no longer exists`, "Open a different folder in Finder.");
    }
    throw error;
  }
  try {
    await access(path, constants.W_OK);
  } catch {
    throw new FileKitError(
      "folder-read-only",
      `Can't write to ${path}`,
      "Pick another folder or check its permissions.",
    );
  }
}

export interface ResolveOptions {
  defaultFolder: string;
  /** Runs FRONT_WINDOW_SCRIPT and returns its trimmed output. */
  queryFinder: () => Promise<string>;
}

/**
 * Picks where new items go. The front Finder window wins. Only "no window open" and
 * special Finder views fall back to the default folder; permission problems and missing
 * folders are reported instead of silently writing somewhere else.
 */
export async function resolveTargetFolder(options: ResolveOptions): Promise<TargetFolder> {
  let output: string;
  try {
    output = await options.queryFinder();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isPermissionError(message)) {
      throw new FileKitError(
        "finder-permission-denied",
        "Raycast isn't allowed to control Finder",
        "Allow it in System Settings → Privacy & Security → Automation.",
      );
    }
    throw new FileKitError("finder-unavailable", "Couldn't ask Finder for its folder", message);
  }

  let target: TargetFolder;
  if (output === "") {
    target = { kind: "fallback", path: options.defaultFolder, reason: "no-window" };
  } else if (output === "::special::") {
    target = { kind: "fallback", path: options.defaultFolder, reason: "special-location" };
  } else {
    const path = output.length > 1 && output.endsWith(sep) ? output.slice(0, -1) : output;
    target = { kind: "finder", path };
  }
  await assertWritableFolder(target.path);
  return target;
}

export function describeTarget(target: TargetFolder, home: string = homedir()): string {
  const short =
    target.path === home
      ? "~"
      : target.path.startsWith(home + sep)
        ? `~${target.path.slice(home.length)}`
        : target.path;
  return target.kind === "fallback" ? `${short} (default folder)` : short;
}
