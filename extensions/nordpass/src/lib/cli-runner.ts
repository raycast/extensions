import { type ChildProcess, spawn } from "node:child_process";
import crypto from "node:crypto";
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
const MAX_FILE_STDOUT_BYTES = 32 * 1024 * 1024;
const STRIPPED_ENV_KEYS = ["NODE_ENV", "NODE_OPTIONS", "DEBUG", "FORCE_COLOR", "CLICOLOR", "CLICOLOR_FORCE"] as const;

export function buildChildEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...baseEnv };
  for (const key of STRIPPED_ENV_KEYS) {
    delete env[key];
  }
  env.NO_COLOR = "1";
  return env;
}

function openAnonymousStdoutFd(): number | null {
  const tmpPath = path.join(os.tmpdir(), `raycast-np-${process.pid}-${crypto.randomBytes(8).toString("hex")}`);
  let fd: number | null = null;
  try {
    fd = fs.openSync(tmpPath, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600);
    // Unlink immediately before spawn so no path exists on disk while the child runs,
    // and the kernel frees the inode automatically even on SIGKILL/crash.
    fs.unlinkSync(tmpPath);
    return fd;
  } catch {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors during cleanup.
      }
    }
    return null;
  }
}

function readStdoutFromFd(fd: number): string {
  const size = fs.fstatSync(fd).size;
  if (size === 0) {
    return "";
  }
  if (size > MAX_FILE_STDOUT_BYTES) {
    throw new NordPassCliError("COMMAND_FAILED", "NordPass CLI output exceeded maximum supported size.");
  }
  const buf = Buffer.allocUnsafe(size);
  let offset = 0;
  while (offset < size) {
    const bytesRead = fs.readSync(fd, buf, offset, size - offset, offset);
    if (bytesRead === 0) {
      break;
    }
    offset += bytesRead;
  }
  return buf.toString("utf8", 0, offset);
}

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

  // Fail closed when a user explicitly configures a custom CLI path so the Master Password
  // is never sent to a different binary than the one they chose.
  const trimmedCustom = options?.customPath?.trim();
  if (trimmedCustom) {
    const resolvedCustom = expandHome(trimmedCustom, homeDir);
    return isExecutable(resolvedCustom, existsSync, accessSync) ? resolvedCustom : null;
  }

  const candidates: string[] = [path.join(homeDir, ".local", "bin", "np"), "/opt/homebrew/bin/np", "/usr/local/bin/np"];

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

export function isValidJson(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return false;
  }
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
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

function getSanitizedErrorMessage(code: NordPassErrorCode, exitCode: number): string {
  switch (code) {
    case "CONSENT_REQUIRED":
      return "NordPass CLI requires one-time privacy consent before running non-interactively.";
    case "NOT_AUTHENTICATED":
      return "You are not signed in to NordPass CLI. Run 'np signin' in Terminal.";
    case "VAULT_LOCKED":
      return "Your NordPass vault is locked. Unlock it to continue.";
    case "INVALID_PASSWORD":
      return "Incorrect Master Password.";
    case "ITEM_NOT_FOUND":
      return "The requested vault item could not be found.";
    default:
      return `NordPass CLI command failed (exit code ${exitCode}).`;
  }
}

export function classifyCliError(result: CommandExecutionResult): NordPassCliError {
  const structured = tryParseStructuredError(result.stdout) ?? tryParseStructuredError(result.stderr);
  const combinedRaw = [result.stdout, result.stderr]
    .filter((s) => s.trim().length > 0)
    .join("\n")
    .trim();
  const combinedForMatching = [structured?.message ?? "", ...(structured?.hints ?? []), combinedRaw].join("\n");

  const code = mapErrorCode(structured?.code, combinedForMatching);

  if (code === "CLI_BUSY") {
    return createBusyError(combinedForMatching, result.exitCode);
  }

  if (code === "CONSENT_REQUIRED") {
    return new NordPassCliError("CONSENT_REQUIRED", getSanitizedErrorMessage(code, result.exitCode), {
      hints: ["Run 'np consent' once in Terminal to save your privacy preferences."],
      exitCode: result.exitCode,
    });
  }

  return new NordPassCliError(code, getSanitizedErrorMessage(code, result.exitCode), {
    exitCode: result.exitCode,
  });
}

export function createSpawnCommandRunner(binaryPath: string): CommandRunner {
  return (req: CommandExecutionRequest): Promise<CommandExecutionResult> =>
    new Promise<CommandExecutionResult>((resolve, reject) => {
      if (req.signal?.aborted) {
        reject(new NordPassCliError("ABORTED", "Request canceled."));
        return;
      }

      const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const busyGraceMs = req.busyGraceMs ?? DEFAULT_BUSY_GRACE_MS;
      let settled = false;
      let stdout = "";
      let stderr = "";
      let hasRealOutput = false;
      let busyTimer: ReturnType<typeof setTimeout> | null = null;

      const stdoutFd = req.captureStdoutViaFile ? openAnonymousStdoutFd() : null;
      let stdoutFdClosed = false;

      const closeStdoutFd = () => {
        if (stdoutFd !== null && !stdoutFdClosed) {
          stdoutFdClosed = true;
          try {
            fs.closeSync(stdoutFd);
          } catch {
            // Ignore close errors during cleanup.
          }
        }
      };

      const hasFileOutput = (): boolean => {
        if (stdoutFd === null || stdoutFdClosed) {
          return false;
        }
        try {
          return fs.fstatSync(stdoutFd).size > 0;
        } catch {
          return false;
        }
      };

      let child: ChildProcess;
      try {
        child = spawn(binaryPath, req.args, {
          shell: false,
          stdio: ["pipe", stdoutFd ?? "pipe", "pipe"],
          env: buildChildEnv(),
        });
      } catch {
        closeStdoutFd();
        reject(new NordPassCliError("COMMAND_FAILED", "Failed to start NordPass CLI."));
        return;
      }

      const onAbort = () => {
        finish(() => {
          child.kill("SIGKILL");
          reject(new NordPassCliError("ABORTED", "Request canceled."));
        });
      };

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
        req.signal?.removeEventListener("abort", onAbort);
        closeStdoutFd();
        fn();
      };

      req.signal?.addEventListener("abort", onAbort, { once: true });

      const clearBusyTimer = () => {
        if (busyTimer) {
          clearTimeout(busyTimer);
          busyTimer = null;
        }
      };

      const checkBusy = () => {
        if (settled || hasRealOutput || busyTimer) {
          return;
        }
        const combined = `${stderr}\n${stdout}`;
        if (extractBusyPid(combined) !== null) {
          busyTimer = setTimeout(() => {
            if (hasRealOutput || hasFileOutput()) {
              clearBusyTimer();
              return;
            }
            finish(() => {
              child.kill("SIGKILL");
              reject(createBusyError(`${stderr}\n${stdout}`));
            });
          }, busyGraceMs);
        }
      };

      const timer = setTimeout(() => {
        if (stdoutFd !== null && !stdoutFdClosed) {
          try {
            stdout = readStdoutFromFd(stdoutFd);
          } catch {
            // Leave stdout as-is when reading partial output during timeout.
          }
        }
        finish(() => {
          child.kill("SIGKILL");
          const combined = [stderr.trim(), stdout.trim()].filter(Boolean).join("\n");
          if (hasConsentPrompt(combined) && !isValidJson(stdout)) {
            reject(
              new NordPassCliError(
                "CONSENT_REQUIRED",
                "NordPass CLI requires one-time privacy consent before running non-interactively.",
                {
                  hints: ["Run 'np consent' once in Terminal to save your privacy preferences."],
                },
              ),
            );
            return;
          }
          if (!hasRealOutput && !stdout.trim() && extractBusyPid(combined) !== null) {
            reject(createBusyError(combined));
            return;
          }
          const seconds = Math.max(1, Math.round(timeoutMs / 1000));
          reject(
            new NordPassCliError("TIMEOUT", `NordPass CLI command timed out after ${seconds}s.`, {
              hints: ["Make sure NordPass CLI is not waiting for an interactive prompt or another np process."],
            }),
          );
        });
      }, timeoutMs);

      if (child.stdout) {
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => {
          stdout += chunk;
          if (chunk.trim().length > 0 && extractBusyPid(chunk) === null && !hasConsentPrompt(chunk)) {
            hasRealOutput = true;
            clearBusyTimer();
            return;
          }
          checkBusy();
        });
      }

      if (child.stderr) {
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk: string) => {
          stderr += chunk;
          checkBusy();
        });
      }

      child.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") {
          finish(() =>
            reject(
              new NordPassCliError("CLI_NOT_FOUND", "NordPass CLI binary was not found at the configured path.", {
                hints: ["Install NordPass CLI or check 'NordPass CLI Path' in extension preferences."],
              }),
            ),
          );
          return;
        }
        finish(() => reject(new NordPassCliError("COMMAND_FAILED", "Failed to start NordPass CLI.")));
      });

      child.on("close", (code) => {
        if (settled) {
          return;
        }
        if (stdoutFd !== null && !stdoutFdClosed) {
          try {
            stdout = readStdoutFromFd(stdoutFd);
          } catch (err) {
            finish(() =>
              reject(
                err instanceof NordPassCliError
                  ? err
                  : new NordPassCliError("COMMAND_FAILED", "Failed to read output from NordPass CLI."),
              ),
            );
            return;
          }
        }
        finish(() =>
          resolve({
            stdout,
            stderr,
            exitCode: code ?? 1,
          }),
        );
      });

      if (child.stdin) {
        child.stdin.on("error", () => {
          // Ignore EPIPE when the child exits before consuming stdin.
        });

        if (req.stdinData !== undefined) {
          child.stdin.write(req.stdinData);
        }
        child.stdin.end();
      }
    });
}
