import { getApplications } from "@raycast/api";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";

export const downloadURL = "https://github.com/dlev02/Lull/releases/latest";
export type Mode = "ambient" | "deep";
export type Slider = "blur" | "tint" | "grain" | "transition" | "sensitivity";
export type Status = Record<Slider, number> & {
  ok: true;
  enabled: boolean;
  active: boolean;
  mode: Mode;
  tintColor: string;
  monochrome: boolean;
  appWide: boolean;
  screens: "global" | "per-screen";
  stageBlur: boolean;
  shake: boolean;
  peeking: boolean;
  reveal: "fade" | "focus" | "pointer";
  autoHide: "off" | "dock" | "menu-bar" | "both";
  cornerPeek: boolean;
  ignored: string[];
  groups: string[][];
  standDown?: "off" | "peeking" | "ignored-app" | "no-window" | "mission-control";
  frontApp?: string;
  frontBundleID?: string;
  focusedWindow?: number;
};

export interface Diagnostics {
  ok: true;
  version: string;
  build: string;
  macOS: string;
  displays: { name: string; size: [number, number]; scale: number }[];
  stageManager: boolean;
  blurBackend: string;
  overlays: number;
  evaluations: number;
  accessibility: boolean;
  reduceTransparency: boolean;
  status: Omit<Status, "ok">;
  log: string[];
}

export type Command =
  | ["status" | "toggle" | "on" | "off" | "reset"]
  | ["mode", Mode | "toggle"]
  | ["monochrome" | "app-wide" | "stage-blur" | "shake" | "corner-peek" | "peek", "toggle"]
  | [Slider | "tint-color", string]
  | ["screens", Status["screens"]]
  | ["reveal", Status["reveal"]]
  | ["auto-hide", Status["autoHide"]]
  | ["panel", "show"]
  | ["ignore", "add" | "remove" | "toggle", string]
  | ["group", "add", ...string[]]
  | ["group", "remove", string];

export class LullNotInstalledError extends Error {
  constructor() {
    super("Download Lull and move it to Applications, then try again.");
  }
}

let executable: string | undefined;

function bundlePaths(bundle: string) {
  return ["Lull", "lull"].map((name) => join(bundle, "Contents/MacOS", name));
}

async function findExecutable(paths: string[]) {
  for (const path of new Set(paths)) {
    try {
      await access(path, constants.X_OK);
      if ((await stat(path)).isFile()) return path;
    } catch {
      // An uninstalled app can still appear in Launch Services.
    }
  }
}

async function resolveExecutable() {
  const installed = await findExecutable(bundlePaths("/Applications/Lull.app"));
  if (installed) return installed;

  const apps = await getApplications().catch(() => []);
  const bundles = apps.filter((app) => app.bundleId === "io.github.dlev02.lull").map((app) => app.path);
  bundles.push(join(homedir(), "Applications/Lull.app"));
  const path = await findExecutable([
    ...bundles.flatMap(bundlePaths),
    "/usr/local/bin/lull",
    "/opt/homebrew/bin/lull",
    ...(process.env.PATH ?? "")
      .split(delimiter)
      .filter(Boolean)
      .map((dir) => join(dir, "lull")),
  ]);
  if (!path) throw new LullNotInstalledError();
  return path;
}

const run = promisify(execFile);

async function execute(args: string[], retry = true): Promise<{ stdout: string; stderr: string; failure?: Error }> {
  executable ??= await resolveExecutable();
  const path = executable;
  try {
    return await run(path, args, { timeout: 15_000, encoding: "utf8" });
  } catch (e) {
    const error = e as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
    if (error.code === "ENOENT" || error.code === "EACCES") {
      if (executable === path) executable = undefined;
      if (retry) return execute(args, false);
      throw new LullNotInstalledError();
    }
    return { stdout: error.stdout ?? "", stderr: error.stderr ?? "", failure: error };
  }
}

export function lull(...args: ["diagnostics"]): Promise<Diagnostics>;
export function lull(...args: Command): Promise<Status>;
export async function lull(...args: Command | ["diagnostics"]): Promise<Status | Diagnostics> {
  if (!args[0] || args[0].startsWith("-")) throw new Error("Expected a Lull command.");
  const { stdout, stderr, failure } = await execute(args);

  // Lull writes its structured error to stdout even on exit code 1.
  let reply;
  try {
    reply = JSON.parse(stdout);
  } catch {
    throw new Error(stderr.trim() || failure?.message || "Lull returned invalid JSON. Update Lull and try again.");
  }
  if (reply?.ok === false && typeof reply.error === "string") throw new Error(reply.error);
  if (failure || reply?.ok !== true)
    throw new Error(stderr.trim() || failure?.message || "Unexpected response from Lull.");
  return reply;
}

export function modeName(mode: Mode) {
  return mode === "ambient" ? "Ambient" : "Deep";
}
