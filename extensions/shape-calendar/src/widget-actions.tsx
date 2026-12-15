import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  launchCommand,
} from "@raycast/api";

export function WidgetActions({
  command,
  title,
  signedOut,
  revalidate,
  activityId,
}: {
  command: string;
  title: string;
  signedOut: boolean;
  revalidate: () => void;
  activityId?: string;
}) {
  return (
    <ActionPanel>
      <Action
        title={signedOut ? "Sign in to Shape Calendar" : title}
        icon={signedOut ? Icon.Person : Icon.AppWindow}
        onAction={() =>
          launchCommand({
            name: command,
            type: LaunchType.UserInitiated,
            ...(activityId ? { context: { activityId } } : {}),
          })
        }
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={async () => {
          await revalidate();
        }}
      />
      <Action.OpenInBrowser
        title="Open in Shape"
        url="https://shapecalendar.com/today"
      />
    </ActionPanel>
  );
}
