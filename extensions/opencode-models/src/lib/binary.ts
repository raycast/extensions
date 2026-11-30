import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { OpenCodeModelsError } from "./errors.ts";

const execFileAsync = promisify(execFile);

const MACOS_LINUX_EXTRA_BIN_DIRS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  ".opencode/bin",
  ".local/bin",
  ".bun/bin",
  ".npm-global/bin",
] as const;

export interface BinaryDeps {
  platform?: NodeJS.Platform;
  homedir?: string;
  env?: NodeJS.ProcessEnv;
  isExecutable?: (filePath: string) => boolean;
  runVersionCommand?: (filePath: string, env: Record<string, string>) => Promise<string>;
}

/**
 * Parses the major version number from a semver-like string (e.g. "2.4.3" or "v2.3.2-beta.1").
 */
export function parseSemverMajor(version: string): number | undefined {
  const trimmed = version.trim();
  const match = /^v?(\d+)\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.exec(trimmed);
  if (!match) return undefined;
  return Number.parseInt(match[1], 10);
}

/**
 * Returns true if the version string represents OpenCode >= 2.0.0.
 */
export function isOpenCodeV2(version: string): boolean {
  const major = parseSemverMajor(version);
  return major !== undefined && major >= 2;
}

/**
 * Extracts a semver string from `opencode --version` stdout.
 */
export function parseVersionOutput(output: string): string | undefined {
  const match = /v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)/.exec(output.trim());
  return match?.[1];
}

/**
 * Expands a leading `~` or `~/` path prefix using the provided home directory.
 */
export function expandHomePath(inputPath: string, homeDir: string = os.homedir()): string {
  if (inputPath === "~") return homeDir;
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return path.join(homeDir, inputPath.slice(2));
  }
  return inputPath;
}

/**
 * Builds a process environment with common CLI binary directories prepended to PATH
 * so background GUI launches (such as Raycast) find Homebrew and user-installed CLIs.
 */
export function buildEnrichedEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (typeof value === "string") {
      out[key] = value;
    }
  }

  if (platform === "win32") {
    return out;
  }

  const currentPath = out.PATH ?? "/usr/bin:/bin:/usr/sbin:/sbin";
  const currentEntries = currentPath.split(path.delimiter).filter(Boolean);
  const extraDirs = MACOS_LINUX_EXTRA_BIN_DIRS.map((dir) => (dir.startsWith("/") ? dir : path.join(homeDir, dir)));

  const seen = new Set<string>();
  const merged: string[] = [];
  for (const dir of [...extraDirs, ...currentEntries]) {
    if (!seen.has(dir)) {
      seen.add(dir);
      merged.push(dir);
    }
  }
  out.PATH = merged.join(path.delimiter);
  return out;
}

function defaultIsExecutable(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function defaultRunVersionCommand(filePath: string, env: Record<string, string>): Promise<string> {
  const { stdout, stderr } = await execFileAsync(filePath, ["--version"], {
    env,
    timeout: 5000,
    encoding: "utf8",
  });
  return `${stdout}\n${stderr}`.trim();
}

/**
 * Returns candidate filesystem paths where OpenCode CLI may be installed.
 */
export function getCandidateBinaryPaths(
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir(),
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const candidates: string[] = [];

  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA ?? path.join(homeDir, "AppData", "Local");
    const appData = env.APPDATA ?? path.join(homeDir, "AppData", "Roaming");
    candidates.push(
      path.join(localAppData, "opencode", "opencode.exe"),
      path.join(homeDir, ".opencode", "bin", "opencode.exe"),
      path.join(homeDir, ".bun", "bin", "opencode.exe"),
      path.join(appData, "npm", "opencode.cmd"),
      path.join(localAppData, "Microsoft", "WinGet", "Links", "opencode.exe"),
    );
  } else {
    for (const dir of MACOS_LINUX_EXTRA_BIN_DIRS) {
      const resolvedDir = dir.startsWith("/") ? dir : path.join(homeDir, dir);
      candidates.push(path.join(resolvedDir, "opencode"));
    }
  }

  const rawPath = env.PATH ?? "";
  for (const dir of rawPath.split(path.delimiter).filter(Boolean)) {
    if (platform === "win32") {
      candidates.push(path.join(dir, "opencode.exe"), path.join(dir, "opencode.cmd"), path.join(dir, "opencode"));
    } else {
      candidates.push(path.join(dir, "opencode"));
    }
  }

  return [...new Set(candidates)];
}

/**
 * Resolves the OpenCode CLI executable path using explicit preference, known install directories, and PATH.
 */
export function resolveOpenCodeBinary(customPath?: string, deps: BinaryDeps = {}): string {
  const platform = deps.platform ?? process.platform;
  const homeDir = deps.homedir ?? os.homedir();
  const env = deps.env ?? process.env;
  const isExecutable = deps.isExecutable ?? defaultIsExecutable;

  const trimmedCustom = customPath?.trim();
  if (trimmedCustom) {
    const expanded = expandHomePath(trimmedCustom, homeDir);
    if (isExecutable(expanded)) {
      return expanded;
    }
    throw new OpenCodeModelsError(
      "not_installed",
      `OpenCode CLI was not found or is not executable at "${expanded}".`,
      {
        hint: "Update OpenCode CLI Path in extension preferences or leave it empty to auto-detect.",
      },
    );
  }

  for (const candidate of getCandidateBinaryPaths(platform, homeDir, env)) {
    if (isExecutable(candidate)) {
      return candidate;
    }
  }

  throw new OpenCodeModelsError("not_installed", "OpenCode CLI (>= 2.0) could not be found on this system.", {
    hint: "Install OpenCode 2.0+ (for example via Homebrew or opencode.ai), or configure OpenCode CLI Path in extension preferences.",
  });
}

/**
 * Executes `opencode --version` and verifies the installed CLI is version 2.0.0 or newer.
 */
export async function verifyOpenCodeBinaryVersion(
  binaryPath: string,
  env: Record<string, string>,
  deps: BinaryDeps = {},
): Promise<string> {
  const runVersion = deps.runVersionCommand ?? defaultRunVersionCommand;
  let output: string;
  try {
    output = await runVersion(binaryPath, env);
  } catch (err) {
    throw new OpenCodeModelsError("not_installed", `Failed to execute "${binaryPath} --version".`, {
      hint: "Ensure OpenCode >= 2.0 is installed correctly and runnable.",
      cause: err,
    });
  }

  const version = parseVersionOutput(output);
  if (!version) {
    throw new OpenCodeModelsError(
      "unsupported_version",
      `Could not determine OpenCode version from "${binaryPath} --version" output: "${output}".`,
      { hint: "OpenCode Models requires OpenCode >= 2.0." },
    );
  }

  if (!isOpenCodeV2(version)) {
    throw new OpenCodeModelsError(
      "unsupported_version",
      `OpenCode v${version} was found at "${binaryPath}", but OpenCode >= 2.0 is required.`,
      { hint: "Upgrade OpenCode to v2.0 or newer to use this extension." },
    );
  }

  return version;
}
