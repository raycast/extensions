import { accessSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

export function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** First executable among `preferred` (if set) and the fallback candidates. */
export function resolveBinary(
  name: string,
  preferred: string | undefined,
  candidates: string[],
): string {
  const ordered = [preferred?.trim(), ...candidates]
    .filter((c): c is string => !!c)
    .map(expandHome);
  for (const candidate of ordered) {
    if (isExecutable(candidate)) return candidate;
  }
  throw new Error(`${name} binary not found. Tried: ${ordered.join(", ")}`);
}

export const REX_CANDIDATES = [
  "/opt/homebrew/bin/rex",
  "/usr/local/bin/rex",
  "~/.local/bin/rex",
  // The CLI that ships inside the Mac app, for when nothing is linked onto PATH.
  "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex",
];
