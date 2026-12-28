import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

import { parseAntigravityQuotaSummaryResponse } from "./parser.ts";
import type { AntigravityError, AntigravityUsage } from "./types.ts";

const execFileAsync = promisify(execFile);

export const AGY_BINARY_NAME = "agy";

const AGY_PATH_ENV_KEYS = ["AGY_PATH", "AGY_CLI_PATH"];
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_BUFFER_BYTES = 1024 * 1024;

export type AgyBinaryResolver = () => string | null;
export type AgyCommandRunner = (binaryPath: string, args: string[], timeoutMs: number) => Promise<string>;

function cleanString(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function executableExtensions(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string[] {
  if (platform !== "win32") {
    return [""];
  }

  return (
    cleanString(env.PATHEXT)
      ?.split(";")
      .map((ext) => ext.trim().toLowerCase())
      .filter((ext) => ext.length > 0) ?? [".exe", ".cmd", ".bat", ".com"]
  );
}

function isExecutableFile(filePath: string, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): boolean {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return false;
    }

    if (platform === "win32") {
      return executableExtensions(env, platform).includes(path.extname(filePath).toLowerCase());
    }

    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveAgyBinaryFromPathEnv(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): string | null {
  const pathEnv = cleanString(env.PATH);
  if (!pathEnv) {
    return null;
  }

  const delimiter = platform === "win32" ? ";" : ":";
  const pathDirs = pathEnv.split(delimiter).filter((dir) => dir.length > 0);
  for (const dir of pathDirs) {
    for (const ext of executableExtensions(env, platform)) {
      const candidate = path.join(dir, `${AGY_BINARY_NAME}${ext}`);
      if (isExecutableFile(candidate, env, platform)) {
        return candidate;
      }
    }
  }

  return null;
}

export function resolveAgyBinaryPath(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir(),
  platform: NodeJS.Platform = process.platform,
): string | null {
  for (const key of AGY_PATH_ENV_KEYS) {
    const fromEnv = cleanString(env[key]);
    if (fromEnv && isExecutableFile(fromEnv, env, platform)) {
      return fromEnv;
    }
  }

  const fromPathEnv = resolveAgyBinaryFromPathEnv(env, platform);
  if (fromPathEnv) {
    return fromPathEnv;
  }

  const commonCandidates =
    platform === "win32"
      ? [
          ...(cleanString(env.LOCALAPPDATA)
            ? [path.join(cleanString(env.LOCALAPPDATA) as string, "Programs", "antigravity-cli", "agy.exe")]
            : []),
          path.join(homeDir, ".local", "bin", "agy.exe"),
        ]
      : [
          path.join(homeDir, ".local", "bin", AGY_BINARY_NAME),
          "/opt/homebrew/bin/agy",
          "/usr/local/bin/agy",
          "/usr/bin/agy",
        ];

  for (const candidate of commonCandidates) {
    if (isExecutableFile(candidate, env, platform)) {
      return candidate;
    }
  }

  return null;
}

async function runAgyCommand(binaryPath: string, args: string[], timeoutMs: number): Promise<string> {
  const { stdout } = await execFileAsync(binaryPath, args, {
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER_BYTES,
  });
  return stdout;
}

function parseJsonPayload(stdout: string): unknown {
  const trimmed = stdout.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed);
  } catch {
    const jsonStart = trimmed.indexOf("{");
    if (jsonStart > 0) {
      try {
        return JSON.parse(trimmed.slice(jsonStart));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Fetch Antigravity quota via the official `agy usage --json` CLI command.
 * Returns null when `agy` is unavailable, fails, or returns no usable quota groups,
 * allowing callers to fall back to OAuth or preserve the local probe error.
 */
export async function fetchAntigravityCliUsage(
  resolveBinary: AgyBinaryResolver = resolveAgyBinaryPath,
  runCommand: AgyCommandRunner = runAgyCommand,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ usage: AntigravityUsage | null; error: AntigravityError | null } | null> {
  const binaryPath = resolveBinary();
  if (!binaryPath) {
    return null;
  }

  let stdout: string;
  try {
    stdout = await runCommand(binaryPath, ["usage", "--json"], timeoutMs);
  } catch {
    return null;
  }

  const parsed = parseJsonPayload(stdout);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (typeof record.status === "string" && record.status.toUpperCase() !== "SUCCESS") {
    return null;
  }

  const result = parseAntigravityQuotaSummaryResponse(parsed);
  if (result.error || !result.usage) {
    return null;
  }

  return result;
}
