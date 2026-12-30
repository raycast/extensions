import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync } from "node:fs";
import { createInterface } from "node:readline";
import type { JsonEnvelope } from "./ingest.ts";

/**
 * Runs signal-cli as short-lived processes: there is no background process. Each call starts signal-cli,
 * so calls take a second or more. signal-cli locks its account data and waits for the lock, so
 * concurrent calls (e.g. a send during a background receive) are serialised by signal-cli itself.
 */

export interface CliTarget {
  bin: string;
  account: string;
  /** signal-cli's data folder (`--config`); signal-cli's default when unset. */
  dataDir?: string;
}

/** The global arguments every call for an account starts with. */
function accountArgs(target: CliTarget): string[] {
  return [...(target.dataDir ? ["--config", target.dataDir] : []), "-a", target.account];
}

// Raycast doesn't start commands with the user's shell PATH; signal-cli's launcher needs to find java.
export function childEnv(): NodeJS.ProcessEnv {
  return { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${process.env.PATH ?? ""}` };
}

export class RpcError extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

function lastLines(text: string, n = 5): string {
  return text.trim().split("\n").slice(-n).join("\n");
}

/** Reads the envelopes from a file of signal-cli `-o json` output, skipping anything else (e.g. a cut-off last line). */
export function readEnvelopes(file: string): JsonEnvelope[] {
  if (!existsSync(file)) return [];
  const envelopes: JsonEnvelope[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line) as { envelope?: JsonEnvelope };
      if (msg.envelope) envelopes.push(msg.envelope);
    } catch {
      // signal-cli only prints JSON with -o json; ignore anything else.
    }
  }
  return envelopes;
}

/**
 * Fetches queued messages from the server once, writing signal-cli's output to `outFile`, and returns
 * their envelopes. signal-cli deletes messages from the server as it prints them, so it runs detached and
 * writes to a file rather than a pipe: if Raycast unloads the command mid-receive, signal-cli still finishes
 * and the messages wait in `outFile` for the next sync instead of being lost. `onSpawn` gets its pid.
 */
export function receive(
  target: CliTarget,
  outFile: string,
  opts: { waitSeconds?: number; timeoutMs?: number; ignoreAttachments?: boolean; onSpawn?: (pid: number) => void } = {},
): Promise<JsonEnvelope[]> {
  return new Promise((resolve, reject) => {
    const errFile = `${outFile}.err`;
    const out = openSync(outFile, "a", 0o600);
    const err = openSync(errFile, "w", 0o600);
    let child: ChildProcess;
    try {
      child = spawn(
        target.bin,
        [
          "-o",
          "json",
          ...accountArgs(target),
          "receive",
          "-t",
          String(opts.waitSeconds ?? 2),
          "--ignore-stories",
          "--ignore-avatars",
          "--ignore-stickers",
          ...(opts.ignoreAttachments ? ["--ignore-attachments"] : []),
        ],
        { env: childEnv(), stdio: ["ignore", out, err], detached: true },
      );
    } finally {
      closeSync(out);
      closeSync(err);
    }
    if (child.pid !== undefined) opts.onSpawn?.(child.pid);
    const kill = setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs ?? 120_000);
    const stderr = () => {
      const text = existsSync(errFile) ? readFileSync(errFile, "utf8") : "";
      rmSync(errFile, { force: true });
      return text;
    };
    child.on("error", (e) => {
      clearTimeout(kill);
      stderr();
      reject(new Error(`Could not start signal-cli (${target.bin}): ${e.message}`));
    });
    child.on("close", (code, signal) => {
      clearTimeout(kill);
      const errText = stderr();
      const envelopes = readEnvelopes(outFile);
      // Messages already printed have been deleted from the server, so return them even on failure.
      if (code === 0 || envelopes.length > 0) resolve(envelopes);
      else reject(new Error(`signal-cli receive failed (${signal ?? `exit ${code}`}): ${lastLines(errText)}`));
    });
  });
}

/** Runs a plain signal-cli subcommand for the account (e.g. `unregister`) and returns its stdout. */
export function runCommand(target: CliTarget, args: string[], timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(target.bin, [...accountArgs(target), ...args], {
      env: childEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const kill = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (c: Buffer) => (stdout += c.toString()));
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("error", (err) => {
      clearTimeout(kill);
      reject(new Error(`Could not start signal-cli (${target.bin}): ${err.message}`));
    });
    child.on("close", (code, signal) => {
      clearTimeout(kill);
      if (code === 0) resolve(stdout);
      else reject(new Error(`signal-cli ${args[0]} failed (${signal ?? `exit ${code}`}): ${lastLines(stderr)}`));
    });
  });
}

export interface RpcRequest {
  method: string;
  params?: Record<string, unknown>;
}

export type RpcOutcome = { ok: true; result: unknown } | { ok: false; error: RpcError };

/**
 * Starts `signal-cli jsonRpc` without receiving, runs the requests in order in one JVM, then exits.
 * Resolves with one outcome per request.
 */
export function rpc(target: CliTarget, requests: RpcRequest[], timeoutMs = 180_000): Promise<RpcOutcome[]> {
  if (requests.length === 0) return Promise.resolve([]); // stdin would never be closed
  return new Promise((resolve, reject) => {
    const child = spawn(target.bin, [...accountArgs(target), "jsonRpc", "--receive-mode=manual"], {
      env: childEnv(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    // Writing to a signal-cli that already exited fails with EPIPE; without a listener that would crash the
    // command. The exit itself is reported by "close" below.
    child.stdin.on("error", () => undefined);
    const outcomes: (RpcOutcome | undefined)[] = requests.map(() => undefined);
    let answered = 0;
    let stderr = "";
    const kill = setTimeout(() => child.kill("SIGKILL"), timeoutMs);

    createInterface({ input: child.stdout }).on("line", (line) => {
      let msg: { id?: number; result?: unknown; error?: { code: number; message: string } };
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (typeof msg.id !== "number" || msg.id < 1 || msg.id > requests.length || outcomes[msg.id - 1]) return;
      outcomes[msg.id - 1] = msg.error
        ? { ok: false, error: new RpcError(msg.error.code, msg.error.message) }
        : { ok: true, result: msg.result };
      answered++;
      if (answered === requests.length) child.stdin.end();
    });
    child.stderr.on("data", (c: Buffer) => (stderr += c.toString()));
    child.on("error", (err) => {
      clearTimeout(kill);
      reject(new Error(`Could not start signal-cli (${target.bin}): ${err.message}`));
    });
    child.on("close", (code, signal) => {
      clearTimeout(kill);
      if (answered === requests.length) resolve(outcomes as RpcOutcome[]);
      else reject(new Error(`signal-cli exited before answering (${signal ?? `exit ${code}`}): ${lastLines(stderr)}`));
    });

    requests.forEach((r, i) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: i + 1, method: r.method, params: r.params ?? {} }) + "\n"),
    );
  });
}

/** Runs one request and returns its result, throwing its error. */
export async function rpcOne<T = unknown>(
  target: CliTarget,
  method: string,
  params?: Record<string, unknown>,
): Promise<T> {
  const [outcome] = await rpc(target, [{ method, params }]);
  if (!outcome.ok) throw outcome.error;
  return outcome.result as T;
}
