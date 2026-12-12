import { execFile, spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";

// Raycast starts commands with a minimal PATH, so add the usual Homebrew and system folders.
const EXTRA_PATH = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];

export function commandEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: [...EXTRA_PATH, process.env.PATH ?? ""].filter(Boolean).join(":"),
    HOMEBREW_NO_ENV_HINTS: "1",
  };
}

export interface RunResult {
  stdout: string;
  stderr: string;
  /** Exit code; 0 on success. */
  code: number;
}

/** Runs a program and resolves with its output, also for non-zero exits. Rejects only if it can't run or times out. */
export function run(file: string, args: string[], timeoutMs = 30_000): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { env: commandEnv(), timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "ENOENT") return reject(new Error(`${file} was not found`));
          if (error.killed) return reject(new Error(`${path.basename(file)} timed out`));
          return resolve({ stdout: String(stdout), stderr: String(stderr), code: typeof code === "number" ? code : 1 });
        }
        resolve({ stdout: String(stdout), stderr: String(stderr), code: 0 });
      },
    );
  });
}

/**
 * Runs a long-lived program (like dns-sd) and collects its output until `ms` pass
 * or `done` returns true, then stops it.
 */
export function collect(file: string, args: string[], ms: number, done?: (output: string) => boolean): Promise<string> {
  return new Promise((resolve) => {
    let output = "";
    let finished = false;
    const child = spawn(file, args, { env: commandEnv() });
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      child.kill();
      resolve(output);
    };
    const timer = setTimeout(finish, ms);
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      if (done?.(output)) finish();
    });
    child.on("error", finish);
    child.on("close", finish);
  });
}

/** Last non-empty lines of program output, for error messages. */
export function tail(text: string, lines = 2): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-lines)
    .join(" ");
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** True if something accepts TCP connections on host:port within the timeout. */
export function isPortOpen(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (open: boolean) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}
