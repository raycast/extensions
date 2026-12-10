import {
  Action,
  ActionPanel,
  Icon,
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
        shortcut={{ modifiers: ["cmd"], key: "r" }}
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
