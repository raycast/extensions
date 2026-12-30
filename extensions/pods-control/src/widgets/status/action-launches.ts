import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import {
  CLI_SETUP_COMMAND_NAME,
  CYCLE_LISTENING_MODE_COMMAND_NAME,
  PODS_STATUS_COMMAND_NAME,
  TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
} from "../../commands/names";
import { isCommandTurnedOffError } from "./command-turned-off-error";
import type { CommandAction } from "./card-model";

const IMMEDIATE_LAUNCH_FAILURE_WAIT_MILLISECONDS = 1_000;

interface CommandLaunch {
  commandName: string;
  commandTitle: string;
  launchType: LaunchType;
}

export const COMMAND_ACTION_LAUNCHES: Record<CommandAction, CommandLaunch> = {
  "cycle-listening-mode": {
    commandName: CYCLE_LISTENING_MODE_COMMAND_NAME,
    commandTitle: "Cycle Listening Mode",
    launchType: LaunchType.UserInitiated,
  },
  "toggle-conversation-awareness": {
    commandName: TOGGLE_CONVERSATION_AWARENESS_COMMAND_NAME,
    commandTitle: "Toggle Conversation Awareness",
    launchType: LaunchType.UserInitiated,
  },
  "refresh-pods-status": {
    commandName: PODS_STATUS_COMMAND_NAME,
    commandTitle: "Refresh Pods Status",
    launchType: LaunchType.Background,
  },
  "manage-cli": {
    commandName: CLI_SETUP_COMMAND_NAME,
    commandTitle: "Manage CLI",
    launchType: LaunchType.UserInitiated,
  },
};

type LaunchOutcome = { hasFailed: false } | { hasFailed: true; error: unknown };

const LAUNCH_STILL_RUNNING = Symbol("launch still running");

function waitForImmediateLaunchOutcome(
  launchOutcome: Promise<LaunchOutcome>,
): Promise<LaunchOutcome | typeof LAUNCH_STILL_RUNNING> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const stillRunning = new Promise<typeof LAUNCH_STILL_RUNNING>((resolve) => {
    timeout = setTimeout(() => resolve(LAUNCH_STILL_RUNNING), IMMEDIATE_LAUNCH_FAILURE_WAIT_MILLISECONDS);
  });
  return Promise.race([launchOutcome, stillRunning]).finally(() => clearTimeout(timeout));
}

function logLaunchFailure(commandTitle: string, error: unknown): void {
  console.error(`Failed to launch ${commandTitle} from the Pods Status widget`, error);
}

async function reportImmediateLaunchFailure(commandTitle: string, error: unknown): Promise<void> {
  if (isCommandTurnedOffError(error)) {
    await showToast({
      style: Toast.Style.Failure,
      title: `${commandTitle} is turned off`,
      message: "Turn it on in Raycast Settings to use it from the card",
    });
    return;
  }
  logLaunchFailure(commandTitle, error);
  await showToast({
    style: Toast.Style.Failure,
    title: `Couldn't launch ${commandTitle}`,
    message: error instanceof Error ? error.message : String(error),
  });
}

// Report immediate failures without holding the card action open for a slow command.
export async function launchCommandFromAction(action: CommandAction): Promise<void> {
  const { commandName, commandTitle, launchType } = COMMAND_ACTION_LAUNCHES[action];
  const launchOutcome = launchCommand({ name: commandName, type: launchType }).then(
    (): LaunchOutcome => ({ hasFailed: false }),
    (error: unknown): LaunchOutcome => ({ hasFailed: true, error }),
  );

  const immediateLaunchOutcome = await waitForImmediateLaunchOutcome(launchOutcome);
  if (immediateLaunchOutcome === LAUNCH_STILL_RUNNING) {
    void launchOutcome.then((lateLaunchOutcome) => {
      if (lateLaunchOutcome.hasFailed) logLaunchFailure(commandTitle, lateLaunchOutcome.error);
    });
    return;
  }
  if (immediateLaunchOutcome.hasFailed) {
    await reportImmediateLaunchFailure(commandTitle, immediateLaunchOutcome.error);
  }
}
