import { Action, ActionPanel, Icon, launchCommand, LaunchType, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

async function connect() {
  try {
    await launchCommand({ name: "connect", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(new Error("Check that the command is enabled in Raycast Settings.", { cause: error }), {
      title: "Could Not Open Connect Brightspace",
    });
  }
}

export function ErrorState({ message, refresh }: { message: string; refresh: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title="Could Not Load Brightspace"
      description={message}
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
          <Action title="Connect Brightspace" icon={Icon.Person} onAction={connect} />
          <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
