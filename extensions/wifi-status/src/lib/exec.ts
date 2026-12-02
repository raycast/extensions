import { execFile, spawn, type ChildProcess } from "node:child_process";

export interface ExecResult {
  stdout: string;
  stderr: string;
  /** Exit code; null when killed or not started. */
  code: number | null;
  timedOut: boolean;
}

export type Exec = (command: string, args: string[], options?: { timeoutMs?: number }) => Promise<ExecResult>;

/** Absolute paths: Raycast starts extensions with a minimal PATH. */
export const BIN = {
  ping: "/sbin/ping",
  route: "/sbin/route",
  netstat: "/usr/sbin/netstat",
  lsof: "/usr/sbin/lsof",
  scutil: "/usr/sbin/scutil",
  dig: "/usr/bin/dig",
  curl: "/usr/bin/curl",
  networkQuality: "/usr/bin/networkQuality",
  arp: "/usr/sbin/arp",
  networksetup: "/usr/sbin/networksetup",
  open: "/usr/bin/open",
  osascript: "/usr/bin/osascript",
  codesign: "/usr/bin/codesign",
  say: "/usr/bin/say",
  ps: "/bin/ps",
  ifconfig: "/sbin/ifconfig",
  ipconfig: "/usr/sbin/ipconfig",
} as const;

export const TAILSCALE_CLI = [
  "/Applications/Tailscale.app/Contents/MacOS/Tailscale",
  "/opt/homebrew/bin/tailscale",
  "/usr/local/bin/tailscale",
];

/** Runs a command and never throws: failures come back as a result with a non-zero code. */
export const exec: Exec = (command, args, options = {}) =>
  new Promise((resolve) => {
    execFile(
      command,
      args,
      {
        timeout: options.timeoutMs ?? 15_000,
        maxBuffer: 20 * 1024 * 1024,
        env: { ...process.env, LC_ALL: "C", LANG: "C" },
      },
      (error, stdout, stderr) => {
        const err = error as (NodeJS.ErrnoException & { killed?: boolean; code?: number | string }) | null;
        resolve({
          stdout: String(stdout ?? ""),
          stderr: String(stderr ?? "") || (err && typeof err.code === "string" ? err.message : ""),
          code: err ? (typeof err.code === "number" ? err.code : null) : 0,
          timedOut: Boolean(err?.killed),
        });
      },
    );
  });

/** Starts a long-running command and calls `onLine` for each stdout line. */
export function streamLines(command: string, args: string[], onLine: (line: string) => void): ChildProcess {
  const child = spawn(command, args, { env: { ...process.env, LC_ALL: "C" } });
  // A missing or broken binary must not crash the command: it just ends the stream.
  child.on("error", () => undefined);
  let buffer = "";
  child.stdout?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    buffer += chunk;
    let i: number;
    while ((i = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (line) onLine(line);
    }
  });
  return child;
}
