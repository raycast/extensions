import { sshHost } from "./projects.ts";

/** The macOS request-file format consumed by BaoCode's installed CLI bridge. */
export function requestFileContents(path: string): string {
  if (!sshHost(path) || /[\0-\r\n]/.test(path)) {
    throw new Error("A valid saved SSH project location is required.");
  }
  // The remote location is already absolute on its host; / is only the local
  // request cwd used by BaoCode while parsing the following CLI arguments.
  return `/\n-n\n${path}\n`;
}
