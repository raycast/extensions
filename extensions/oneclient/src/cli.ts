import { getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
const file = process.platform === "win32" ? "oneclient.exe" : "oneclient";
const folders = [
  ...(process.env.PATH ?? "").split(delimiter),
  join(homedir(), ".local", "bin"),
  "/opt/homebrew/bin",
  "/usr/local/bin",
];

export const CLI_DOWNLOAD = "https://github.com/Polyfrost/OneLauncher/releases/latest";
const PROBLEMS = {
  missing: "Install the OneClient CLI, or pick it in the extension's settings",
  mismatch: "The OneClient app and its CLI are different versions. Update the CLI, then restart OneClient",
  denied: "The OneClient CLI is not allowed to run. Run chmod +x on it in Terminal",
  outdated: "This needs a newer OneClient CLI",
  timeout: "OneClient took too long to answer",
};

export class CliError extends Error {
  constructor(
    readonly problem: keyof typeof PROBLEMS,
    message = PROBLEMS[problem],
  ) {
    super(message);
  }
}

export const isUnusable = (error: unknown) =>
  error instanceof CliError && ["missing", "mismatch", "denied"].includes(error.problem);

export function cliPath() {
  const path = getPreferenceValues<Preferences>().cli || folders.map((f) => join(f, file)).find(existsSync);
  if (!path || !existsSync(path)) throw new CliError("missing");
  return path;
}

const BUSY = "another terminal is running a OneClient command";

export async function whenFree<T>(work: () => Promise<T>, signal?: AbortSignal) {
  const giveUp = Date.now() + 15_000;
  for (;;) {
    try {
      return await work();
    } catch (error) {
      if (!(error as Error).message.startsWith(BUSY) || Date.now() > giveUp) throw error;
      await setTimeout(100, undefined, { signal });
    }
  }
}

export const runCli = (...options: Parameters<typeof runOnce>) => whenFree(() => runOnce(...options), options[3]);

export async function runOnce(
  args: string[],
  timeout = 30 * 60_000,
  onOutput?: (text: string) => void,
  signal?: AbortSignal,
) {
  try {
    const running = run(cliPath(), args, {
      cwd: homedir(),
      timeout,
      signal,
      maxBuffer: 32 * 1024 * 1024,
      windowsHide: true,
    });
    if (onOutput) {
      running.child.stdout?.on("data", onOutput);
      running.child.stderr?.on("data", (text: string) => text.includes(BUSY) || onOutput(text));
    }
    running.child.stdin?.on("error", () => {}).end();
    return (await running).stdout;
  } catch (error) {
    if (error instanceof CliError || signal?.aborted) throw error;
    const { stdout = "", stderr = "", killed } = error as { stdout?: string; stderr?: string; killed?: boolean };
    const message = (stdout + stderr).replace(/^(warning: .*\n?|error: )/gm, "").trim();
    if ((error as NodeJS.ErrnoException).code === "EACCES") throw new CliError("denied");
    if (killed) throw new CliError("timeout");
    if (message.includes("is a different version")) throw new CliError("mismatch");
    if (/^(unrecognized subcommand|unexpected argument)/.test(message)) throw new CliError("outdated");
    throw message ? new Error(message) : error;
  }
}

export const oneclient = (...args: string[]) => runCli(args);

export const cluster = ({ id }: { id: number }, ...args: string[]) => oneclient("cluster", String(id), ...args);
