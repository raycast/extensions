import * as fs from "node:fs";
import * as path from "node:path";
import { envValue, expandEnv } from "../paths";

/** Where command-line tools often live on macOS, though a GUI app's PATH leaves them out. */
export const EXTRA_POSIX_FOLDERS = ["/usr/local/bin", "/opt/homebrew/bin"];

export interface ResolveOptions {
  /** Folders to search, separated like PATH. Default: the PATH variable. */
  searchPath?: string;
  /** Windows: extensions to try, like PATHEXT. Default: the PATHEXT variable, else .COM;.EXE;.BAT;.CMD. */
  pathExt?: string;
  /** Searched after the PATH folders. Default: none on Windows, {@link EXTRA_POSIX_FOLDERS} elsewhere. */
  extraFolders?: readonly string[];
  env?: NodeJS.ProcessEnv;
}

const windows = process.platform === "win32";

/**
 * Finds a program the way a shell does. A command with a folder in it ("C:\x\tool.exe",
 * "./tool") only has to exist; a bare name is looked up in PATH, trying each PATHEXT extension
 * on Windows when the name has none. Returns the full path, or undefined.
 */
export function resolveExecutable(command: string, options: ResolveOptions = {}): string | undefined {
  const name = command.trim();
  if (!name) {
    return undefined;
  }
  if (path.isAbsolute(name) || name.includes("/") || (windows && name.includes("\\"))) {
    const full = path.resolve(name);
    return isLaunchable(full) ? full : undefined;
  }

  const env = options.env ?? process.env;
  const extensions =
    windows && !path.extname(name)
      ? (options.pathExt ?? envValue(env, "PATHEXT") ?? ".COM;.EXE;.BAT;.CMD")
          .split(";")
          .map((e) => e.trim())
          .filter((e) => e.length > 0)
      : [""];
  const folders = [
    ...(options.searchPath ?? envValue(env, "PATH") ?? "").split(path.delimiter),
    ...(options.extraFolders ?? (windows ? [] : EXTRA_POSIX_FOLDERS)),
  ]
    .map((f) => f.trim().replace(/^"(.*)"$/, "$1"))
    .filter((f) => f.length > 0);

  for (const folder of folders) {
    const dir = windows ? expandEnv(folder, { env }) : folder;
    for (const extension of extensions) {
      const candidate = path.join(dir, name + extension);
      if (isLaunchable(candidate)) {
        return path.resolve(candidate);
      }
    }
  }
  return undefined;
}

/**
 * True for a file that can be started: any file on Windows, an executable one elsewhere.
 * Windows app execution aliases (WindowsApps\wt.exe) cannot be opened, only listed, so a
 * link that is there counts too.
 */
export function isLaunchable(p: string): boolean {
  try {
    const stat = fs.statSync(p, { throwIfNoEntry: false });
    if (!stat?.isFile()) {
      return false;
    }
    if (!windows) {
      fs.accessSync(p, fs.constants.X_OK);
    }
    return true;
  } catch {
    if (!windows) {
      return false;
    }
    try {
      return fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
    } catch {
      return false;
    }
  }
}
