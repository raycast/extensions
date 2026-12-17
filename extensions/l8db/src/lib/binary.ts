import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, win32 } from "node:path";

const APP_BINARY = "Contents/MacOS/l8db";
const BUNDLE_BINARY = `l8db.app/${APP_BINARY}`;

export const APP_ACTIONS = {
  newQuery: "--menu=dock.tab.newQuery",
  newWindow: "--new-window",
  manageConnections: "--menu=dock.go.connections",
};

export function findBinary(
  preferred: string | undefined,
  exists = existsSync,
  platform: string = process.platform,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const custom = preferred?.trim().replace(/^~(?=[\\/])/, homedir());
  if (custom) {
    const file = /\.app\/?$/.test(custom) ? join(custom, APP_BINARY) : custom;
    return exists(file) ? file : null;
  }
  const candidates =
    platform === "win32"
      ? [env.LOCALAPPDATA || win32.join(homedir(), "AppData", "Local"), env.ProgramFiles || "C:\\Program Files"].map(
          (folder) => win32.join(folder, "l8db", "l8db.exe"),
        )
      : [join("/Applications", BUNDLE_BINARY), join(homedir(), "Applications", BUNDLE_BINARY), "/usr/local/bin/l8db"];
  return candidates.find((path) => exists(path)) ?? null;
}

export function errorMessage(error: unknown): string {
  const failure = error as { stderr?: unknown; message?: unknown };
  const stderr = typeof failure?.stderr === "string" ? failure.stderr.trim() : "";
  if (stderr) return stderr;
  return typeof failure?.message === "string" ? failure.message : String(error);
}
