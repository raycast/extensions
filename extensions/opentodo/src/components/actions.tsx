import {
  Action,
  Icon,
  LaunchType,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import type { Filter } from "../tasks";

export const browse = (filter: Filter = "all", taskId?: string) =>
  launchCommand({
    name: "search-tasks",
    type: LaunchType.UserInitiated,
    context: { filter, taskId },
  });
export const ask = (filter: Filter, taskId?: string) =>
  launchCommand({
    name: "ask-ai",
    type: LaunchType.UserInitiated,
    context: { filter, taskId },
  });

export function ConnectionActions() {
  return (
    <>
      <Action
        title="Check Connection"
        icon={Icon.Network}
        onAction={() =>
          launchCommand({ name: "connection", type: LaunchType.UserInitiated })
        }
      />
      <Action
        title="Open Extension Settings"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </>
  );
}
