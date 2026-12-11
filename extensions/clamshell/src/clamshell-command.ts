import { execFile } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { join } from "node:path";

// Clamshell 2.1 and later ship a `clamshell` command inside the app bundle
// (Contents/Helpers/clamshell). It waits for the app's answer, prints one line
// and exits 0 (done), 1 (refused or failed), 2 (usage) or 3 (not running or
// not answering). `arm` opens Clamshell first if it is not running and waits
// up to 15 seconds for it to start.

export const EXIT_DONE = 0;
export const EXIT_REFUSED = 1;
export const EXIT_NOT_RUNNING = 3;
/** The command could not be started, or did not finish in time. */
export const EXIT_NO_RESULT = -1;

const TIMEOUT_MS = 30_000;

export interface CommandResult {
  exitCode: number;
  line: string;
}

export function commandPath(applicationPath: string): string {
  return join(applicationPath, "Contents", "Helpers", "clamshell");
}

export async function hasCommand(applicationPath: string): Promise<boolean> {
  try {
    await access(commandPath(applicationPath), constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function runCommand(
  applicationPath: string,
  args: string[],
): Promise<CommandResult> {
  return new Promise((resolve) => {
    // Arguments are passed directly, never through a shell.
    execFile(
      commandPath(applicationPath),
      args,
      { timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 },
      (error, stdout, stderr) => {
        const output = `${stdout ?? ""}`.trim() || `${stderr ?? ""}`.trim();
        const line = output.split("\n")[0]?.trim() ?? "";
        if (!error) {
          resolve({ exitCode: EXIT_DONE, line });
        } else if (typeof error.code === "number" && !error.killed) {
          resolve({ exitCode: error.code, line });
        } else {
          resolve({ exitCode: EXIT_NO_RESULT, line });
        }
      },
    );
  });
}

export type ClamshellState =
  "armed" | "paused" | "disarmed" | "restore-pending" | "not-running";

const STATES: readonly ClamshellState[] = [
  "armed",
  "paused",
  "disarmed",
  "restore-pending",
  "not-running",
];

/** Reads `clamshell status --json`; undefined when the answer is unusable. */
export async function readState(
  applicationPath: string,
): Promise<{ state?: ClamshellState; result: CommandResult }> {
  const result = await runCommand(applicationPath, ["status", "--json"]);
  if (result.exitCode !== EXIT_DONE && result.exitCode !== EXIT_NOT_RUNNING) {
    return { result };
  }
  try {
    const value: unknown = JSON.parse(result.line);
    const state = (value as { state?: unknown })?.state;
    if (typeof state === "string" && STATES.includes(state as ClamshellState)) {
      return { state: state as ClamshellState, result };
    }
  } catch {
    // Fall through: an older or unexpected answer.
  }
  return { result };
}
