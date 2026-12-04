import {
  Action,
  ActionPanel,
  Icon,
  launchCommand,
  LaunchType,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";

async function connect() {
  try {
    await launchCommand({ name: "connect", type: LaunchType.UserInitiated });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Open Connect Brightspace",
      message: "Check that the command is enabled in Raycast Settings.",
    });
  }
}

export function ErrorState({
  message,
  refresh,
}: {
  message: string;
  refresh: () => Promise<void>;
}) {
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title="Could Not Load Brightspace"
      description={message}
      actions={
        <ActionPanel>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={refresh}
          />
          <Action
            title="Connect Brightspace"
            icon={Icon.Person}
            onAction={connect}
          />
          <Action
            title="Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
