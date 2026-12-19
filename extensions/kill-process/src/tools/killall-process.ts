import { Action, Tool } from "@raycast/api";
import { isCriticalProcess } from "../utils/kill";
import { getPlatformSpecificErrorHelp } from "../utils/platform";
import { killProcessesByName } from "../utils/process";

type Input = {
  /**
   * Exact process name to kill all instances of (e.g. "node", "Google Chrome Helper")
   */
  processName: string;

  /**
   * Whether to force kill with elevated privileges
   */
  force?: boolean;
};

/**
 * Kill all processes with a given name, using killall on macOS and a literal name match on Windows.
 * Provide the exact process name. All running instances with that name will be terminated.
 */
export default async function killAllProcesses(input: Input) {
  const processName = input.processName.trim();
  if (!processName || processName === "-") {
    throw new Error("A valid process name is required");
  }

  let outcome;
  try {
    ({ outcome } = await killProcessesByName(processName, input.force));
  } catch (error) {
    const errorHelp = getPlatformSpecificErrorHelp("kill", input.force ?? false);
    throw new Error(`${errorHelp.title}: ${error instanceof Error ? error.message : "Unknown error"}`);
  }

  if (outcome === "not-found") {
    throw new Error(`No running process is named "${processName}".`);
  }
  if (outcome === "still-running") {
    throw new Error(`"${processName}" was asked to close and is still running. Use force to end it.`);
  }
  if (outcome !== "killed") {
    throw new Error(`"${processName}" could not be ended. Windows requires administrator rights for it.`);
  }

  return {
    success: true,
    message: `Killed all "${processName}" processes`,
  };
}

export const confirmation: Tool.Confirmation<Input> = async (input: Input) => {
  const info: { name: string; value: string }[] = [{ name: "Process Name", value: input.processName }];

  if (input.force) {
    info.push({ name: "Force", value: "Yes (elevated privileges)" });
  }

  if (isCriticalProcess(input.processName)) {
    info.push({
      name: "Warning",
      value: "The system depends on this process. Ending it can crash it or end your session.",
    });
    return { style: Action.Style.Destructive, info };
  }

  return { info };
};
