import { execFile } from "node:child_process";
import type { VoyagerAddress } from "./address.ts";

/** Runs a command without a shell and reports only whether it succeeded. */
export type CommandRunner = (file: string, args: string[]) => Promise<boolean>;

export const runCommand: CommandRunner = (file, args) =>
  new Promise((resolve) => {
    execFile(file, args, (error) => resolve(error === null));
  });

/** Opens the app in the foreground. */
export function openVoyagerApp(address: VoyagerAddress, run: CommandRunner = runCommand): Promise<boolean> {
  return run("/usr/bin/open", ["-b", address.bundleId]);
}

/** Opens an app link in Voyager. */
export function openAppLink(address: VoyagerAddress, link: string, run: CommandRunner = runCommand): Promise<boolean> {
  return run("/usr/bin/open", ["-b", address.bundleId, link]);
}

/** Reveals an item in Finder. Folders open themselves; files are selected in their parent folder. */
export function revealInFinder(path: string, run: CommandRunner = runCommand): Promise<boolean> {
  return run("/usr/bin/open", ["-R", path]);
}

/** Opens a file with its default macOS application. */
export function openWithSystemApp(path: string, run: CommandRunner = runCommand): Promise<boolean> {
  return run("/usr/bin/open", [path]);
}

/** Launches the app in the background without focusing it. Used by the bridge when the socket is absent. */
export function launchAppInBackground(address: VoyagerAddress, run: CommandRunner = runCommand): Promise<boolean> {
  return run("/usr/bin/open", ["-g", "-b", address.bundleId]);
}
