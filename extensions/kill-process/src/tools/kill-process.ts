import { exec } from "child_process";
import { Action, Tool } from "@raycast/api";
import { Process } from "../types";
import { isCriticalProcess, isValidProcessId, killOnWindows } from "../utils/kill";
import { getKillCommand, getPlatformSpecificErrorHelp, isWindows } from "../utils/platform";
import { fetchRunningProcesses } from "../utils/process";

/**
 * Input type for killing a process
 */
type Input = {
  /**
   * App name to kill
   */
  processName?: string;

  /**
   * Process ID to kill
   */
  id: number;

  /**
   * Path to the process to kill
   */
  path?: string;

  /**
   * Whether to force kill the process (requires elevated privileges)
   */
  force?: boolean;
};

async function findRunningProcess(processId: number): Promise<Process | undefined> {
  return (await fetchRunningProcesses()).find((item) => item.id === processId);
}

function isSameName(a: string, b: string): boolean {
  const normalize = (name: string) =>
    name
      .trim()
      .toLowerCase()
      .replace(/\.exe$/, "");
  return normalize(a) === normalize(b);
}

/**
 * Kill a process.
 * Provide the process ID to kill.
 * If the process is not found, the tool will return an error.
 */
export default async function killProcess(input: Input) {
  // A process id of 0 or below means "a whole group of processes" to the kill command.
  if (!isValidProcessId(input.id)) {
    throw new Error("A process ID must be a positive whole number.");
  }

  const processInfo = input.processName ? `${input.processName} ` : "";
  const killed = { success: true, message: `Killed process: ${processInfo}(PID: ${input.id})` };

  if (isWindows) {
    const running = await findRunningProcess(input.id);
    if (!running) {
      throw new Error(`No running process has PID ${input.id}.`);
    }
    // Process ids are reused: the id may have passed to another program since it was listed.
    if (input.processName && !isSameName(input.processName, running.processName)) {
      throw new Error(
        `PID ${input.id} now belongs to "${running.processName}", not "${input.processName}". List the processes again.`,
      );
    }

    // The result says whether the process is really gone; taskkill's own answer does not.
    const { outcome } = await killOnWindows({
      targets: [{ id: running.id, startedAt: running.startedAt }],
      force: input.force ?? false,
    });
    if (outcome === "killed" || outcome === "not-found") {
      return killed;
    }
    throw new Error(
      outcome === "still-running"
        ? `${processInfo}(PID: ${input.id}) was asked to close and is still running. Use force to end it.`
        : `${processInfo}(PID: ${input.id}) could not be ended. Windows requires administrator rights for it.`,
    );
  }

  return new Promise((resolve, reject) => {
    const command = getKillCommand(input.id, input.force);

    exec(command, (killErr) => {
      if (killErr) {
        const errorHelp = getPlatformSpecificErrorHelp("kill", input.force || false);
        const error = new Error(`${errorHelp.title}: ${killErr.message}`);
        reject(error);
        return;
      }

      resolve(killed);
    });
  });
}

/**
 * Because forcibly killing a process can cause data loss or undesired system changes,
 * let's ask for user confirmation before proceeding.
 */
export const confirmation: Tool.Confirmation<Input> = async (input: Input) => {
  // What the id belongs to right now, so the user confirms the process and not just a number.
  const running = isValidProcessId(input.id) ? await findRunningProcess(input.id).catch(() => undefined) : undefined;
  const processName = running?.processName ?? input.processName;
  const path = running?.path || input.path;

  const info: { name: string; value: string }[] = [];

  // Only add Process Name if it's known and non-empty
  if (processName) {
    info.push({ name: "Process Name", value: processName });
  }

  // Always add PID as it's required
  info.push({ name: "PID", value: String(input.id) });

  // Only add Path if it's known and non-empty
  if (path) {
    info.push({ name: "Path", value: path });
  }

  if (processName && isCriticalProcess(processName)) {
    info.push({
      name: "Warning",
      value: "The system depends on this process. Ending it can crash it or end your session.",
    });
    return { style: Action.Style.Destructive, info };
  }

  return { info };
};
