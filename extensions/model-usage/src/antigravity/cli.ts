/**
 * Antigravity quota from the Antigravity CLI (`agy usage --json`), which reports every quota group —
 * Gemini and third-party — even when the Google quota API only returns some of them. Pure Node (no
 * @raycast/api) so it runs under `node --test`.
 */
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { antigravitySignInExpired } from "./auth.ts";
import type { AntigravityError } from "./types.ts";

const AGY_PATHS = [path.join(os.homedir(), ".local", "bin", "agy"), "/opt/homebrew/bin/agy", "/usr/local/bin/agy"];
const AGY_TIMEOUT_MS = 30_000;
/** More output than any usage report; past it the CLI is stopped and the run counts as failed. */
const AGY_MAX_OUTPUT_BYTES = 4 * 1024 * 1024;

/**
 * What `agy usage --json` said. Both null when the CLI isn't installed. The error never carries the
 * CLI's own output, which goes into the unencrypted cache otherwise.
 */
export type AgyUsageRun = { stdout: string | null; error: AntigravityError | null };

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The first place `agy` is installed, or null. */
export function findAgyBinary(candidates: readonly string[] = AGY_PATHS): string | null {
  return candidates.find(isExecutable) ?? null;
}

function jsonOrNull(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Turns `agy usage --json` output into the `{ groups }` quota-summary shape the parser reads.
 * Null when the output isn't a successful usage report.
 */
export function agyUsageToQuotaSummary(raw: string): { groups: unknown[] } | null {
  const report = jsonOrNull(raw) as {
    status?: unknown;
    command?: { name?: unknown; data?: { groups?: unknown } };
  } | null;
  if (report?.status !== "SUCCESS" || report.command?.name !== "usage") return null;
  const groups = report.command.data?.groups;
  if (!Array.isArray(groups)) return null;

  return {
    groups: groups.map((group: Record<string, unknown>) => ({
      displayName: group?.name ?? group?.displayName,
      description: group?.description,
      buckets: (Array.isArray(group?.buckets) ? group.buckets : [])
        .filter((bucket: Record<string, unknown>) => bucket && bucket.disabled !== true)
        .map((bucket: Record<string, unknown>) => {
          const resetTime = bucket.reset_time ?? bucket.resetTime;
          return {
            bucketId: bucket.id ?? bucket.bucketId,
            displayName: bucket.name ?? bucket.displayName,
            window: bucket.window,
            remainingFraction: bucket.remaining_fraction ?? bucket.remainingFraction,
            // The epoch means the window hasn't started, so there's no reset to show.
            resetTime: typeof resetTime === "string" && Date.parse(resetTime) > 0 ? resetTime : undefined,
          };
        }),
    })),
  };
}

/** The failures `agy` explains in its output: too old for `usage`, or signed out. Null for anything else. */
export function classifyAgyOutput(output: string): AntigravityError | null {
  if (output.includes('unexpected argument "usage"')) {
    return { type: "cli_outdated", message: "Update the Antigravity CLI (agy 1.5.22 or later)." };
  }
  if (output.includes("Please sign in to view account usage")) {
    return antigravitySignInExpired();
  }
  return null;
}

/** A failed `agy usage` run as an error, from its output and how it ended. */
export function agyFailure(output: string, ending: { timedOut?: boolean } = {}): AntigravityError {
  return (
    classifyAgyOutput(output) ??
    (ending.timedOut
      ? { type: "network_error", message: "The Antigravity CLI took too long to answer. Try again later." }
      : { type: "unknown", message: "The Antigravity CLI couldn't read usage. Run `agy usage` to see why." })
  );
}

/** Runs `agy usage --json`. Reports why it failed, so a signed-out or outdated CLI isn't shown as "not running". */
export async function runAgyUsage(binary: string | null = findAgyBinary()): Promise<AgyUsageRun> {
  if (!binary) return { stdout: null, error: null };
  return new Promise((resolve) => {
    execFile(
      binary,
      ["usage", "--json"],
      {
        timeout: AGY_TIMEOUT_MS,
        cwd: os.homedir(),
        env: { ...process.env, AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
        maxBuffer: AGY_MAX_OUTPUT_BYTES,
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve({ stdout, error: null });
          return;
        }
        const code = (error as NodeJS.ErrnoException).code;
        // Removed between finding it and running it: same as not installed.
        if (code === "ENOENT") {
          resolve({ stdout: null, error: null });
          return;
        }
        const timedOut = error.killed === true && code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";
        resolve({ stdout: null, error: agyFailure(`${stderr}\n${stdout}`, { timedOut }) });
      },
    );
  });
}
