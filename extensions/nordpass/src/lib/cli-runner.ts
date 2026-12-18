import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  type CommandExecutionRequest,
  type CommandExecutionResult,
  type CommandRunner,
  NordPassCliError,
  type NordPassErrorCode,
} from "./types";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_BUSY_GRACE_MS = 3_000;

export interface ResolveCliPathOptions {
  customPath?: string;
  homeDir?: string;
  pathEnv?: string;
  existsSync?: (filePath: string) => boolean;
  accessSync?: (filePath: string) => void;
}

function expandHome(inputPath: string, homeDir: string): string {
  if (inputPath === "~") {
    return homeDir;
  }
  if (inputPath.startsWith("~/")) {
    return path.join(homeDir, inputPath.slice(2));
  }
  return inputPath;
}

function isExecutable(filePath: string, existsSync: (p: string) => boolean, accessSync: (p: string) => void): boolean {
  try {
    if (!existsSync(filePath)) {
      return false;
    }
    accessSync(filePath);
    return true;
  } catch {
    return false;
  }
}

export function resolveCliPath(options?: ResolveCliPathOptions): string | null {
  const homeDir = options?.homeDir ?? os.homedir();
  const pathEnv = options?.pathEnv ?? process.env.PATH ?? "";
  const existsSync = options?.existsSync ?? fs.existsSync;
  const accessSync = options?.accessSync ?? ((p: string) => fs.accessSync(p, fs.constants.X_OK));

  const candidates: string[] = [];

  const trimmedCustom = options?.customPath?.trim();
  if (trimmedCustom) {
    candidates.push(expandHome(trimmedCustom, homeDir));
  }

  candidates.push(path.join(homeDir, ".local", "bin", "np"));
  candidates.push("/opt/homebrew/bin/np");
  candidates.push("/usr/local/bin/np");

  for (const dir of pathEnv.split(path.delimiter)) {
    const trimmedDir = dir.trim();
    if (trimmedDir) {
      candidates.push(path.join(trimmedDir, "np"));
    }
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    if (isExecutable(candidate, existsSync, accessSync)) {
      return candidate;
    }
  }

  return null;
}

interface StructuredCliError {
  code?: string;
  message?: string;
  hints?: string[];
}

function tryParseStructuredError(text: string): StructuredCliError | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) {
    return null;
  }
  try {
    const parsed = JSON.parse(trimmed) as { error?: unknown };
    if (parsed && typeof parsed === "object" && parsed.error && typeof parsed.error === "object") {
      const errObj = parsed.error as Record<string, unknown>;
      return {
        code: typeof errObj.code === "string" ? errObj.code : undefined,
        message: typeof errObj.message === "string" ? errObj.message : undefined,
        hints: Array.isArray(errObj.hints) ? errObj.hints.filter((h): h is string => typeof h === "string") : [],
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function hasConsentPrompt(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.includes("share usage data?") || lower.includes("collect usage data");
}

export function extractBusyPid(text: string): string | null {
  const match = text.match(/waiting for another np command to finish(?:\s*\(pid\s*(\d+)\))?/i);
  if (!match) {
    return null;
  }
  return match[1] ?? "";
}

export function createBusyError(text: string, exitCode?: number): NordPassCliError {
  const pid = extractBusyPid(text);
  const pidSuffix = pid ? ` (pid ${pid})` : "";
  return new NordPassCliError(
    "CLI_BUSY",
    `Another NordPass CLI process${pidSuffix} is still running. Close or finish it in Terminal and try again.`,
    {
      hints: [
        pid
          ? `Check the open Terminal window running np (pid ${pid}), let it finish or press Ctrl+C, then retry.`
          : "Close any open Terminal window running np (such as np signin), then retry.",
      ],
      exitCode,
      rawOutput: text.trim() || undefined,
    },
  );
}

function mapErrorCode(rawCode: string | undefined, combinedText: string): NordPassErrorCode {
  const normalizedCode = (rawCode ?? "").toUpperCase();
  const lowerText = combinedText.toLowerCase();

  if (hasConsentPrompt(combinedText)) {
    return "CONSENT_REQUIRED";
  }

  if (extractBusyPid(combinedText) !== null) {
    return "CLI_BUSY";
  }

  if (normalizedCode === "NOT_AUTHENTICATED" || lowerText.includes("not signed in")) {
    return "NOT_AUTHENTICATED";
  }

  if (
    normalizedCode === "INVALID_PASSWORD" ||
    normalizedCode === "WRONG_PASSWORD" ||
    lowerText.includes("invalid master password") ||
    lowerText.includes("incorrect master password") ||
    lowerText.includes("incorrect password") ||
    lowerText.includes("wrong password")
  ) {
    return "INVALID_PASSWORD";
  }

  if (
    normalizedCode === "VAULT_LOCKED" ||
    normalizedCode === "LOCKED" ||
    lowerText.includes("vault is locked") ||
    lowerText.includes("run `np unlock`") ||
    lowerText.includes("unlock your vault")
  ) {
    return "VAULT_LOCKED";
  }

  if (normalizedCode === "NOT_FOUND" || normalizedCode === "ITEM_NOT_FOUND" || lowerText.includes("item not found")) {
    return "ITEM_NOT_FOUND";
  }

  return "COMMAND_FAILED";
}

export function classifyCliError(result: CommandExecutionResult): NordPassCliError {
  const structured = tryParseStructuredError(result.stdout) ?? tryParseStructuredError(result.stderr);
  const combinedRaw = [result.stdout, result.stderr]
    .filter((s) => s.trim().length > 0)
    .join("\n")
    .trim();
  const combinedForMatching = [structured?.message ?? "", ...(structured?.hints ?? []), combinedRaw].join("\n");

  const code = mapErrorCode(structured?.code, combinedForMatching);

  if (code === "CONSENT_REQUIRED") {
    return new NordPassCliError(
      "CONSENT_REQUIRED",
      "NordPass CLI requires one-time privacy consent before running non-interactively.",
      {
        hints: ["Run 'np consent' once in Terminal to save your privacy preferences."],
        exitCode: result.exitCode,
        rawOutput: combinedRaw,
      },
    );
  }

  if (code === "CLI_BUSY") {
    return createBusyError(combinedForMatching, result.exitCode);
  }

  const message =
    structured?.message?.trim() ||
    result.stderr.trim() ||
    result.stdout.trim() ||
    `NordPass CLI exited with code ${result.exitCode}`;

  return new NordPassCliError(code, message, {
    hints: structured?.hints ?? [],
    exitCode: result.exitCode,
    rawOutput: combinedRaw,
  });
}

export function createSpawnCommandRunner(binaryPath: string): CommandRunner {
  return (req: CommandExecutionRequest): Promise<CommandExecutionResult> =>
    new Promise<CommandExecutionResult>((resolve, reject) => {
      const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const busyGraceMs = req.busyGraceMs ?? DEFAULT_BUSY_GRACE_MS;
      let settled = false;
      let stdout = "";
      let stderr = "";
      let busyTimer: ReturnType<typeof setTimeout> | null = null;

      const child = spawn(binaryPath, req.args, {
        shell: false,
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          NO_COLOR: "1",
        },
      });

      const finish = (fn: () => void) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (busyTimer) {
          clearTimeout(busyTimer);
          busyTimer = null;
        }
        fn();
      };

      const checkBusy = () => {
        if (settled || busyTimer) {
          return;
        }
        const combined = `${stderr}\n${stdout}`;
        if (extractBusyPid(combined) !== null) {
          busyTimer = setTimeout(() => {
            finish(() => {
              child.kill("SIGKILL");
              reject(createBusyError(`${stderr}\n${stdout}`));
            });
          }, busyGraceMs);
        }
      };

      const timer = setTimeout(() => {
        finish(() => {
          child.kill("SIGKILL");
          const combined = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
          if (hasConsentPrompt(combined)) {
            reject(
              new NordPassCliError(
                "CONSENT_REQUIRED",
                "NordPass CLI requires one-time privacy consent before running non-interactively.",
                {
                  hints: ["Run 'np consent' once in Terminal to save your privacy preferences."],
                  rawOutput: combined,
                },
              ),
            );
            return;
          }
          if (extractBusyPid(combined) !== null) {
            reject(createBusyError(combined));
            return;
          }
          const snippet = combined.length > 200 ? `${combined.slice(0, 200)}…` : combined;
          reject(
            new NordPassCliError(
              "TIMEOUT",
              snippet
                ? `NordPass CLI command timed out after ${timeoutMs}ms: ${snippet}`
                : `NordPass CLI command timed out after ${timeoutMs}ms`,
              {
                hints: ["Make sure NordPass CLI is not waiting for an interactive prompt or another np process."],
                rawOutput: combined || undefined,
              },
            ),
          );
        });
      }, timeoutMs);

      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        stdout += chunk;
        checkBusy();
      });

      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        stderr += chunk;
        checkBusy();
      });

      child.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") {
          finish(() =>
            reject(
              new NordPassCliError("CLI_NOT_FOUND", `NordPass CLI binary not found at ${binaryPath}`, {
                hints: ["Install NordPass CLI or set its full path in extension preferences."],
              }),
            ),
          );
          return;
        }
        finish(() => reject(new NordPassCliError("COMMAND_FAILED", err.message)));
      });

      child.on("close", (code) => {
        finish(() =>
          resolve({
            stdout,
            stderr,
            exitCode: code ?? 1,
          }),
        );
      });

      child.stdin.on("error", () => {
        // Ignore EPIPE when the child exits before consuming stdin.
      });

      if (req.stdinData !== undefined) {
        child.stdin.write(req.stdinData);
      }
      child.stdin.end();
    });
}
