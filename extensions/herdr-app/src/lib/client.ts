import { access } from "node:fs/promises";
import { constants } from "node:fs";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { parseSnapshot, type Snapshot, type TerminalRow } from "./model";

export interface Settings {
  appPath?: string;
  corePath?: string;
  appHome?: string;
  coreSession?: string;
  revivePath?: string;
  nodePath?: string;
}

export function expandHome(path: string): string {
  return path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
}

export async function resolveBinary(name: "herdr-app" | "hc" | "node", configured?: string): Promise<string> {
  const explicit = configured?.trim();
  const candidates = explicit
    ? [expandHome(explicit)]
    : [
        ...(process.env.PATH || "")
          .split(delimiter)
          .filter(Boolean)
          .map((dir) => join(dir, name)),
        join(homedir(), ".local/bin", name),
        `/opt/homebrew/bin/${name}`,
        `/usr/local/bin/${name}`,
        ...(name === "herdr-app" ? ["/Applications/Herdr.app/Contents/MacOS/herdr-app"] : []),
      ];
  for (const candidate of new Set(candidates)) {
    if (!isAbsolute(candidate)) continue;
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Try the next installation location.
    }
  }
  throw new Error(
    explicit
      ? `Check the configured ${name} binary: ${explicit}`
      : `Cannot find ${name}. Install Herdr App or set its binary path in extension preferences.`,
  );
}

export function commandEnvironment(settings: Settings): NodeJS.ProcessEnv {
  const env = { ...process.env };
  // A Raycast process launched from a managed terminal must still control the configured core.
  for (const key of ["HC_TERMINAL_ID", "HC_TERMINAL_SOCKET", "HC_SOCKET", "HERDR_APP_HOME"]) delete env[key];
  env.HC_SESSION = settings.coreSession?.trim() || "default";
  if (settings.appHome?.trim()) env.HERDR_APP_HOME = expandHome(settings.appHome.trim());
  return env;
}

function errorMessage(stderr: string, fallback: string): string {
  try {
    const parsed = JSON.parse(stderr);
    if (typeof parsed.error === "string") return parsed.error;
    if (typeof parsed.error?.message === "string") return parsed.error.message;
  } catch {
    // Human-readable diagnostics are returned by some CLI versions.
  }
  return stderr.trim() || fallback;
}

export function runExecutable(
  binary: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  timeout: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(binary, args, { encoding: "utf8", env, timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const timedOut = "killed" in error && error.killed;
        reject(
          new Error(
            timedOut
              ? "Command timed out. Refresh and read the terminal before retrying; the action may have completed."
              : errorMessage(stderr, error.message),
          ),
        );
      } else resolve(stdout);
    });
  });
}

export class HerdrClient {
  constructor(private readonly settings: Settings = {}) {}

  async run(tool: "herdr-app" | "hc", args: string[], timeout = 15_000): Promise<string> {
    const binary = await resolveBinary(tool, tool === "herdr-app" ? this.settings.appPath : this.settings.corePath);
    return runExecutable(binary, args, commandEnvironment(this.settings), timeout);
  }

  async snapshot(): Promise<Snapshot> {
    return parseSnapshot(await this.run("herdr-app", ["ls"]));
  }

  async action(command: string, args: Record<string, unknown> = {}): Promise<void> {
    const output = await this.run("herdr-app", ["do", command, JSON.stringify(args)], 30_000);
    if (output.trim()) {
      const result = JSON.parse(output);
      if (result.error)
        throw new Error(
          typeof result.error === "string" ? result.error : result.error.message || "Herdr App command failed",
        );
    }
  }

  async open(): Promise<void> {
    await this.run("herdr-app", []);
  }

  async focus(row: TerminalRow): Promise<void> {
    // UI pane IDs are exact even when two machines both have a terminal called t1.
    await this.action(
      row.pane ? "pane.focus" : "agent.focus",
      row.pane ? { pane: row.pane } : { terminal: row.address },
    );
    await this.open();
  }

  read(address: string): Promise<string> {
    // Visible screen only: reading agent history can send scrolling input to its program.
    return this.run("hc", ["read", "--lines", "0", "--", address]);
  }

  async send(address: string, text: string): Promise<void> {
    if (!text.trim()) throw new Error("Enter a message");
    // Keep the CLI's draft/blocked checks, and never evaluate the message in a shell.
    const output = await this.run("hc", ["send", "--json", "--", address, text], 90_000);
    const result = JSON.parse(output);
    if (result.error) throw new Error(result.error.message || "Message delivery failed");
  }
}
