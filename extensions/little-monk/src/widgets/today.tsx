import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  showToast,
  Toast,
} from "@raycast/api";
import { completeTask } from "../lib/api";
import { formatDurationMinutes, formatShortTime } from "../lib/format";
import type { LittleMonkDestination } from "../lib/links";
import { useSnapshot } from "../lib/use-snapshot";
import { OpenLittleMonkAction, WidgetAuthOrErrorActions, widgetEmptyStateForStatus } from "../lib/widget-helpers";

type Scope = "all" | "today" | "unscheduled";

interface RowItem {
  id: string;
  taskId: string;
  title: string;
  subtitle?: string;
  accessoryText?: string;
  icon: { source: Icon; tintColor?: Color };
  destination: LittleMonkDestination;
  canMarkDone: boolean;
}

export default function TodayWidget() {
  const { scope = "all" } = getPreferenceValues<{ scope?: Scope }>();
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot();

  const rows: RowItem[] = [];
  if (status === "ready" && snapshot) {
    const runningTaskId = snapshot.running?.taskId ?? null;

    if (scope === "all" || scope === "today") {
      const openScheduled = snapshot.todayItems.filter(
        (item) => !item.taskDone && item.state !== "ended" && item.state !== "reviewed",
      );
      // Put any running session first so narrow cards lead with what is happening now.
      openScheduled.sort((a, b) => Number(b.state === "running") - Number(a.state === "running"));

      for (const item of openScheduled) {
        const isRunning = item.state === "running";
        const timeText = formatShortTime(item.start);
        const detail = item.kind === "session" ? `${timeText} · ${formatDurationMinutes(item.minutes)}` : timeText;

        rows.push({
          id: `${item.kind}:${item.id}`,
          taskId: item.taskId,
          title: item.title,
          accessoryText: isRunning ? "Running" : detail,
          icon: isRunning
            ? { source: Icon.Dot, tintColor: Color.Orange }
            : item.urgent
              ? { source: Icon.Bell, tintColor: Color.Red }
              : item.kind === "session"
                ? { source: Icon.Clock, tintColor: Color.Orange }
                : { source: Icon.Circle, tintColor: Color.SecondaryText },
          destination:
            item.kind === "session"
              ? { kind: "session", id: item.id, taskId: item.taskId }
              : { kind: "task", id: item.taskId },
          canMarkDone: item.taskId !== runningTaskId,
        });
      }
    }

    if (scope === "all" || scope === "unscheduled") {
      for (const captured of snapshot.capturedTasks) {
        rows.push({
          id: `captured:${captured.id}`,
          taskId: captured.id,
          title: captured.title,
          accessoryText: "Captured",
          icon: { source: Icon.Circle, tintColor: Color.SecondaryText },
          destination: { kind: "task", id: captured.id },
          canMarkDone: captured.id !== runningTaskId,
        });
      }
    }
  }

  const visibleRows = rows.slice(0, 12);

  async function markDone(item: RowItem) {
    await completeTask(item.taskId, true);
    await showToast({ style: Toast.Style.Success, title: "Marked done", message: item.title });
    await refresh();
  }

  const cardActions =
    status !== "ready" ? (
      <WidgetAuthOrErrorActions status={status} onSignIn={signInAndRefresh} onRefresh={refresh} />
    ) : (
      <ActionPanel>
        <OpenLittleMonkAction title="Open Today" destination={{ kind: "today" }} useNativeApp={useNativeApp} />
        <Action
          title="Add Task"
          icon={Icon.Plus}
          onAction={() => launchCommand({ name: "add-task", type: LaunchType.UserInitiated })}
        />
        <Action
          title="Open Full List"
          icon={Icon.List}
          onAction={() => launchCommand({ name: "today", type: LaunchType.UserInitiated })}
        />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      </ActionPanel>
    );

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={cardActions}>
      {widgetEmptyStateForStatus(status, errorMessage, {
        title: scope === "unscheduled" ? "No captured tasks" : "Nothing left today",
        subtitle: "Press Enter to open Little Monk or add a task",
      })}
      {visibleRows.map((item) => (
        <Widget.List.Item
          key={item.id}
          id={item.id}
          title={item.title}
          icon={item.icon}
          accessories={item.accessoryText ? [{ text: item.accessoryText }] : undefined}
          actions={
            <ActionPanel>
              <OpenLittleMonkAction
                title="Open in Little Monk"
                destination={item.destination}
                useNativeApp={useNativeApp}
              />
              {item.canMarkDone ? (
                <Action title="Mark Task Done" icon={Icon.CheckCircle} onAction={() => markDone(item)} />
              ) : null}
              <Action.CopyToClipboard title="Copy Title" content={item.title} />
              <Action
                title="Add Task"
                icon={Icon.Plus}
                onAction={() => launchCommand({ name: "add-task", type: LaunchType.UserInitiated })}
              />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
