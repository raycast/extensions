import { Action, ActionPanel, Icon, LaunchType, launchCommand } from "@raycast/api";
import { signInWidget } from "../auth";

export function WidgetAuthActions({ error, refresh }: { error: Error | undefined; refresh: () => void }) {
  return (
    <ActionPanel>
      {error ? (
        <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
      ) : (
        <Action
          title="Sign in with Google"
          icon={Icon.Person}
          onAction={async () => {
            await signInWidget();
            refresh();
          }}
        />
      )}
    </ActionPanel>
  );
}

export function WidgetNavigationActions({
  primary = "today",
  refresh,
}: {
  primary?: "today" | "this-week" | "record-activity";
  refresh: () => void;
}) {
  const openToday = (
    <Action
      key="today"
      title="Open Today"
      icon={Icon.List}
      onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
    />
  );
  const openThisWeek = (
    <Action
      key="this-week"
      title="Open This Week"
      icon={Icon.Calendar}
      onAction={() => launchCommand({ name: "this-week", type: LaunchType.UserInitiated })}
    />
  );
  const recordActivity = (
    <Action
      key="record-activity"
      title="Record Activity"
      icon={Icon.Plus}
      onAction={() => launchCommand({ name: "record-activity", type: LaunchType.UserInitiated })}
    />
  );

  const ordered =
    primary === "record-activity"
      ? [recordActivity, openToday, openThisWeek]
      : primary === "this-week"
        ? [openThisWeek, openToday, recordActivity]
        : [openToday, openThisWeek, recordActivity];

  return (
    <ActionPanel>
      {ordered}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );
}
