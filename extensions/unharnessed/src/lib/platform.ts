import os from "os";
import path from "path";

export const isWindows = process.platform === "win32";
export const isMac = process.platform === "darwin";

export const fileManagerName = isWindows ? "File Explorer" : "Finder";

/** Expands a leading `~` and `%VARIABLE%` references (Windows style) in a user-supplied path. */
export function expandPath(input: string): string {
  let value = input.trim();
  value = value.replace(/%([^%]+)%/g, (match, name: string) => process.env[name] ?? match);
  if (value === "~") return os.homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) return path.join(os.homedir(), value.slice(2));
  return value;
}

/** Paths are compared case-insensitively on Windows and on macOS default (case-insensitive) volumes. */
export function samePathKey(value: string): string {
  const normalized = path.normalize(value);
  return isWindows || isMac ? normalized.toLowerCase() : normalized;
}

/** Shows a path with the home folder abbreviated to `~`. */
export function displayPath(value: string): string {
  const home = os.homedir();
  if (samePathKey(value).startsWith(samePathKey(home + path.sep))) return "~" + value.slice(home.length);
  return value;
}
