import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const BUNDLE_BINARY = "l8db.app/Contents/MacOS/l8db";

export const APP_ACTIONS = {
  newQuery: "--menu=dock.tab.newQuery",
  newWindow: "--new-window",
  manageConnections: "--menu=dock.go.connections",
};

export function findBinary(preferred: string | undefined, exists = existsSync): string | null {
  const custom = preferred?.trim().replace(/^~(?=\/)/, homedir());
  if (custom) return exists(custom) ? custom : null;
  const candidates = [
    join("/Applications", BUNDLE_BINARY),
    join(homedir(), "Applications", BUNDLE_BINARY),
    "/usr/local/bin/l8db",
  ];
  return candidates.find((path) => exists(path)) ?? null;
}

export function errorMessage(error: unknown): string {
  const failure = error as { stderr?: unknown; message?: unknown };
  const stderr = typeof failure?.stderr === "string" ? failure.stderr.trim() : "";
  if (stderr) return stderr;
  return typeof failure?.message === "string" ? failure.message : String(error);
}
