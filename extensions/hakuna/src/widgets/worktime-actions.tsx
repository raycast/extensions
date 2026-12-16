import {
  Action,
  ActionPanel,
  Icon,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
} from "@raycast/api";
import { HakunaClient } from "../hakuna-api";

interface WorktimeActionsProps {
  client: HakunaClient;
  isTimerRunning: boolean;
  refresh: () => void;
}

const launch = (name: string) => () =>
  launchCommand({ name, type: LaunchType.UserInitiated });

export function WorktimeActions({
  client,
  isTimerRunning,
  refresh,
}: WorktimeActionsProps) {
  const stopTimer = async () => {
    try {
      const stopped = await client.stopTimer();
      await showToast({
        style: Toast.Style.Success,
        title: "Timer Stopped",
        message: `Stopped at ${stopped.end_time}`,
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to stop timer",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    refresh();
  };

  return (
    <ActionPanel>
      <Action
        title={isTimerRunning ? "Manage Timer" : "Start Timer"}
        icon={isTimerRunning ? Icon.Clock : Icon.Play}
        onAction={launch("timer")}
      />
      {isTimerRunning && (
        <Action title="Stop Timer" icon={Icon.Stop} onAction={stopTimer} />
      )}
      <Action
        title="Add Time Entry"
        icon={Icon.Plus}
        onAction={launch("time-entry")}
      />
      <Action
        title="View Today's Entries"
        icon={Icon.List}
        onAction={launch("time-entries")}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      <Action.OpenInBrowser
        title="Open Hakuna"
        icon={Icon.Globe}
        url="https://app.hakuna.ch"
      />
    </ActionPanel>
  );
}
