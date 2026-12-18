import { Action, ActionPanel, Icon, LaunchType, Toast, launchCommand, showToast } from "@raycast/api";
import { signInWidget } from "../auth";

async function openCommand(name: "today" | "this-week" | "record-activity") {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    // The command may be disabled or unavailable; say so instead of failing silently.
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open command",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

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
      onAction={() => openCommand("today")}
    />
  );
  const openThisWeek = (
    <Action
      key="this-week"
      title="Open This Week"
      icon={Icon.Calendar}
      onAction={() => openCommand("this-week")}
    />
  );
  const recordActivity = (
    <Action
      key="record-activity"
      title="Record Activity"
      icon={Icon.Plus}
      onAction={() => openCommand("record-activity")}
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
