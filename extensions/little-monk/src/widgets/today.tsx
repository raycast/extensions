import { Action, ActionPanel, Color, Icon, Toast, Widget, getPreferenceValues, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { completeTask } from "../lib/api";
import { formatDurationMinutes, formatShortTime } from "../lib/format";
import type { LittleMonkDestination } from "../lib/links";
import { useSnapshot } from "../lib/use-snapshot";
import {
  OpenLittleMonkAction,
  WidgetAuthOrErrorActions,
  safeLaunchCommand,
  widgetEmptyStateForStatus,
} from "../lib/widget-helpers";

interface RowItem {
  id: string;
  taskId: string;
  title: string;
  accessoryText?: string;
  icon: { source: Icon; tintColor?: Color };
  destination: LittleMonkDestination;
  canMarkDone: boolean;
}

export default function TodayWidget() {
  const { scope = "all" } = getPreferenceValues<Preferences.Widgets.Today>();
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot({
    refreshIntervalMs: 60_000,
  });

  const rows: RowItem[] = [];
  if (status === "ready" && snapshot) {
    const runningTaskId = snapshot.running?.taskId ?? null;

    if (scope === "all" || scope === "today") {
      const openScheduled = snapshot.todayItems.filter(
        (item) => !item.taskDone && item.state !== "ended" && item.state !== "reviewed",
      );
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
    try {
      await completeTask(item.taskId, true);
      await showToast({ style: Toast.Style.Success, title: "Marked done", message: item.title });
      await refresh();
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't mark task done" });
    }
  }

  const cardActions =
    status !== "ready" ? (
      <WidgetAuthOrErrorActions status={status} onSignIn={signInAndRefresh} onRefresh={refresh} />
    ) : (
      <ActionPanel>
        <Action
          title="Open Today in Raycast"
          icon={Icon.List}
          onAction={() => safeLaunchCommand("today", "Couldn't open Today")}
        />
        <OpenLittleMonkAction title="Open in Little Monk" destination={{ kind: "today" }} useNativeApp={useNativeApp} />
        <Action
          title="Add Task"
          icon={Icon.Plus}
          onAction={() => safeLaunchCommand("add-task", "Couldn't open Add Task")}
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
              <Action
                title="View in Raycast"
                icon={Icon.List}
                onAction={() => safeLaunchCommand("today", "Couldn't open Today", { selectedId: item.id })}
              />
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
                onAction={() => safeLaunchCommand("add-task", "Couldn't open Add Task")}
              />
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
