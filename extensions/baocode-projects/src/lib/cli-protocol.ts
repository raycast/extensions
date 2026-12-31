import { sshHost } from "./projects.ts";

export const MINIMUM_SSH_VERSION = "2.0.13";

/**
 * Whether a BaoCode build reopens saved `ssh://` projects from a local request.
 * Older builds read the location as a relative local path, so callers must refuse
 * to hand them one. An unreadable version is treated as unsupported.
 */
export function supportsSshProjects(version: string): boolean {
  const parsed = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!parsed) return false;
  const actual = parsed.slice(1, 4).map(Number);
  const required = MINIMUM_SSH_VERSION.split(".").map(Number);
  for (const [index, minimum] of required.entries()) {
    if (actual[index] !== minimum) return actual[index] > minimum;
  }
  return true;
}

/** The macOS request-file format consumed by BaoCode's installed CLI bridge. */
export function requestFileContents(path: string): string {
  if (!sshHost(path) || /[\0-\r\n]/.test(path)) {
    throw new Error("A valid saved SSH project location is required.");
  }
  // The remote location is already absolute on its host; / is only the local
  // request cwd used by BaoCode while parsing the following CLI arguments.
  return `/\n-n\n${path}\n`;
}
