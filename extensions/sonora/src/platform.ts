import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/** Raycast only runs on macOS and Windows, so whatever isn't Windows is a Mac. */
export const isWindows = process.platform === "win32";

const localAppData = () => process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");

/** Where the running app listens: a named pipe on Windows, a file on macOS. */
export const SOCKET = isWindows ? "\\\\.\\pipe\\sonora.sock" : join(tmpdir(), "sonora.sock");

const DATA = isWindows ? join(localAppData(), "sonora") : join(homedir(), "Library", "Caches", "sonora");

/** Where Sonora saves the songs of each playlist. Its command line can't list them. */
export const CACHE = join(DATA, "cache.sqlite");

/** Sonora's log, the only place that tells how a playlist change ended. */
export const LOG = join(DATA, "sonora.log");
export const OLD_LOG = join(DATA, "sonora.log.1");

/** Where Sonora is, unless the settings say otherwise. Its Windows installer can put it in either of two places. */
function usualApp() {
  if (!isWindows) return "/Applications/Sonora.app";
  const forUser = join(localAppData(), "Programs", "Sonora", "sonora.exe");
  const forEveryone = join(process.env.ProgramFiles || "C:\\Program Files", "Sonora", "sonora.exe");
  return !existsSync(forUser) && existsSync(forEveryone) ? forEveryone : forUser;
}

/** The app to open. `chosen` is the location from the settings, which Windows copies with quotes around it. */
export function appAt(chosen?: string) {
  return chosen?.trim().replace(/^"(.*)"$/, "$1") || usualApp();
}

/** The program inside the app that takes commands. On Windows they're the same file. */
export function commandLineOf(app: string) {
  return isWindows ? app : `${app}/Contents/MacOS/sonora`;
}
