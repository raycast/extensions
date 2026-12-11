import { ChildProcess, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { environment, getPreferenceValues } from "@raycast/api";

/** Exit code Yab uses when it is waiting for the person: an approval, a sign-in or an answer. */
export const EXIT_NEEDS_USER = 3;

/** Largest answer `yab exec` returns, in characters. */
export const EXEC_OUTPUT_LIMIT = 32000;

export class YabError extends Error {
  readonly exitCode: number | null;
  readonly output: string;

  constructor(message: string, exitCode: number | null = null, output = "") {
    super(message);
    this.name = "YabError";
    this.exitCode = exitCode;
    this.output = output;
  }

  /** True when Yab is waiting for the person rather than having failed. */
  get needsUser(): boolean {
    return this.exitCode === EXIT_NEEDS_USER;
  }
}

/** The answer was longer than `EXEC_OUTPUT_LIMIT` and Yab cut it, so it can't be parsed. */
export class YabTruncatedError extends YabError {
  constructor(output = "") {
    super("Yab's answer was too long to read in one piece.", null, output);
    this.name = "YabTruncatedError";
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const CANDIDATE_PATHS = [
  join(homedir(), ".local/bin/yab"),
  "/Applications/yab.app/Contents/MacOS/yab",
  "/usr/local/bin/yab",
  "/opt/homebrew/bin/yab",
];

/** Finds the `yab` command: the preference when set, otherwise the usual install locations. */
export function resolveYabPath(): string {
  const { yabPath } = getPreferenceValues<Preferences>();
  const custom = yabPath?.trim();
  if (custom) {
    const expanded = custom.startsWith("~/") ? join(homedir(), custom.slice(2)) : custom;
    if (!existsSync(expanded)) {
      throw new YabError(
        `There is no yab command at ${expanded}. Check "Yab Command Path" in this extension's settings.`,
      );
    }
    return expanded;
  }
  const found = CANDIDATE_PATHS.find((path) => existsSync(path));
  if (!found) {
    throw new YabError(
      "The yab command wasn't found. Install it in Yab › Settings › Developers, or set its path in this extension's settings.",
    );
  }
  return found;
}

/** Yab's own wrapper script sets YAB_CLI before launching the app binary, so every call does too. */
function yabEnvironment(): NodeJS.ProcessEnv {
  return { ...process.env, YAB_CLI: "1" };
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface RunOptions {
  /** Kill the command and fail after this long. Defaults to 20 seconds. */
  timeoutMs?: number;
  /** Exit codes that resolve instead of rejecting. Defaults to `[0]`. */
  okExitCodes?: number[];
}

/**
 * Runs `yab` with the given arguments and waits for it to finish. No shell is involved, so
 * arguments are passed exactly as given.
 */
export function runYab(args: string[], options: RunOptions = {}): Promise<RunResult> {
  const { timeoutMs = 20_000, okExitCodes = [0] } = options;
  return new Promise((resolve, reject) => {
    let command: string;
    try {
      command = resolveYabPath();
    } catch (error) {
      reject(error);
      return;
    }

    const child = spawn(command, args, { env: yabEnvironment(), stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => (stdout += chunk));
    child.stderr.on("data", (chunk: string) => (stderr += chunk));

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new YabError(`The yab command couldn't start: ${error.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (timedOut) {
        reject(new YabError(`Yab didn't answer within ${Math.round(timeoutMs / 1000)} seconds.`, 124, stdout + stderr));
        return;
      }
      const exitCode = code ?? 1;
      if (okExitCodes.includes(exitCode)) {
        resolve({ stdout, stderr, exitCode });
        return;
      }
      reject(new YabError(describeFailure(stdout, stderr, exitCode), exitCode, stdout + stderr));
    });
  });
}

/**
 * Starts `yab` in its own process group, writing everything it prints to `logPath`, and returns
 * without waiting. The process outlives this command, so closing Raycast never interrupts a task.
 */
export function spawnDetached(args: string[], logPath: string): ChildProcess {
  const command = resolveYabPath();
  const descriptor = openSync(logPath, "w");
  try {
    const child = spawn(command, args, {
      env: yabEnvironment(),
      detached: true,
      stdio: ["ignore", descriptor, descriptor],
    });
    child.on("error", () => undefined);
    child.unref();
    return child;
  } finally {
    closeSync(descriptor);
  }
}

/** Folder for the output of tasks this extension started or is following. */
export function logsDirectory(): string {
  const directory = join(environment.supportPath, "logs");
  mkdirSync(directory, { recursive: true });
  return directory;
}

interface ToolEnvelope {
  content?: { type?: string; text?: string }[];
  isError?: boolean;
  _meta?: Record<string, { truncated?: boolean } | undefined>;
}

interface DecodedEnvelope {
  text: string;
  isError: boolean;
  truncated: boolean;
}

/** `yab exec --json` and `yab settings ... --json` wrap their answer in an MCP-style envelope. */
function decodeEnvelope(stdout: string): DecodedEnvelope | undefined {
  let envelope: ToolEnvelope;
  try {
    envelope = JSON.parse(stdout) as ToolEnvelope;
  } catch {
    return undefined;
  }
  if (!envelope || !Array.isArray(envelope.content)) return undefined;
  const text = envelope.content
    .map((part) => part.text ?? "")
    .join("\n")
    // `exec` appends a "(2 steps)" line after the script's own return value.
    .replace(/\n?\(\d+ steps?\)\s*$/, "");
  const truncated = Object.values(envelope._meta ?? {}).some((meta) => meta?.truncated === true);
  return { text, isError: envelope.isError === true, truncated };
}

function messageFromToolText(text: string): string {
  try {
    const parsed = JSON.parse(text) as { error?: unknown };
    if (parsed && typeof parsed.error === "string" && parsed.error) return parsed.error;
  } catch {
    // Not JSON: a script error such as "Error: Can't find variable".
  }
  return text.replace(/^Error:\s*/, "").trim();
}

function describeFailure(stdout: string, stderr: string, exitCode: number): string {
  const envelope = decodeEnvelope(stdout);
  if (envelope?.text.trim()) return messageFromToolText(envelope.text);
  const text = (stderr.trim() || stdout.trim())
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(" ");
  if (text) return text.length > 300 ? `${text.slice(0, 300)}…` : text;
  return `The yab command exited with code ${exitCode}.`;
}

function decodeOrThrow(stdout: string): DecodedEnvelope {
  const envelope = decodeEnvelope(stdout);
  if (!envelope) throw new YabError("Yab returned an answer this extension can't read.", null, stdout);
  if (envelope.isError) throw new YabError(messageFromToolText(envelope.text), 1, stdout);
  if (envelope.truncated) throw new YabTruncatedError(stdout);
  return envelope;
}

/**
 * Runs JavaScript through `yab exec` and returns the text it returned. This drives the browser
 * directly; no AI model is started.
 */
export async function execText(script: string, timeoutSeconds = 20): Promise<string> {
  const { stdout } = await runYab(
    ["exec", script, "--json", "--timeout", String(timeoutSeconds), "--output-limit", String(EXEC_OUTPUT_LIMIT)],
    { timeoutMs: (timeoutSeconds + 5) * 1000 },
  );
  return decodeOrThrow(stdout).text;
}

/** Like `execText`, for scripts that end with `return JSON.stringify(...)`. */
export async function execJson<T>(script: string, timeoutSeconds = 20): Promise<T> {
  const text = await execText(script, timeoutSeconds);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new YabError("Yab returned an answer this extension can't read.", null, text);
  }
}

export interface ApplyResult {
  action: string;
  status: string;
  before?: unknown;
  after?: unknown;
  operationId?: string;
  target?: string;
  undo?: { available: boolean; changeId: string };
}

/**
 * Applies one of Yab's native actions (`yab settings apply`), such as changing a setting, pinning a
 * tab or switching space. Rejects with `needsUser` when Yab wants the person's yes first.
 *
 * @param target `kind:id`, for example `tab:<uuid>` or `space:<uuid>`. Defaults to the app.
 */
export async function applyAction(
  action: string,
  args: Record<string, unknown> = {},
  target?: string,
): Promise<ApplyResult> {
  const cli = ["settings", "apply", action, JSON.stringify(args)];
  if (target) cli.push("--target", target);
  cli.push("--json");
  // Yab hands control back about 15 seconds after it starts waiting for the person.
  const { stdout } = await runYab(cli, { timeoutMs: 45_000 });
  const { text } = decodeOrThrow(stdout);
  try {
    return JSON.parse(text) as ApplyResult;
  } catch {
    throw new YabError("Yab returned an answer this extension can't read.", null, text);
  }
}
