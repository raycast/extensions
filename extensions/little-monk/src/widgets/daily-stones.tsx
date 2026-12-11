import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { formatDurationMinutes } from "../lib/format";
import { useSnapshot } from "../lib/use-snapshot";
import {
  OpenLittleMonkAction,
  WidgetAuthOrErrorActions,
  safeLaunchCommand,
  widgetEmptyStateForStatus,
} from "../lib/widget-helpers";

export default function DailyStonesWidget() {
  const { snapshot, status, errorMessage, isLoading, useNativeApp, refresh, signInAndRefresh } = useSnapshot({
    refreshIntervalMs: 60_000,
  });
  const stones = status === "ready" ? (snapshot?.stones ?? null) : null;
  const scheduledTaskCount =
    status === "ready" && snapshot ? new Set(snapshot.todayItems.map((item) => item.taskId)).size : 0;
  const totalTasksToday = stones ? Math.max(scheduledTaskCount, stones.completedTaskCount) : 0;

  const offersClose = stones !== null && (stones.doingCount >= 2 || new Date().getHours() >= 18);

  const actions =
    status !== "ready" ? (
      <WidgetAuthOrErrorActions status={status} onSignIn={signInAndRefresh} onRefresh={refresh} />
    ) : (
      <ActionPanel>
        <Action
          title="View Today & Stones"
          icon={Icon.List}
          onAction={() => safeLaunchCommand("today", "Couldn't open Today", { selectedId: "stones:doing" })}
        />
        <OpenLittleMonkAction
          title={offersClose ? "Close Your Day" : "Open Today"}
          destination={offersClose ? { kind: "close-day" } : { kind: "today" }}
          useNativeApp={useNativeApp}
          icon={Icon.Sun}
        />
        <OpenLittleMonkAction
          title="Open Insights"
          destination={{ kind: "insights" }}
          useNativeApp={useNativeApp}
          icon={Icon.BarChart}
        />
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
      </ActionPanel>
    );

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {widgetEmptyStateForStatus(status, errorMessage, {
        title: "Daily Stones",
        subtitle: "Complete a task or finish a focus session to place a stone",
      })}
      {stones ? (
        <>
          <Widget.Stats.Item
            id="done"
            title="Tasks done"
            value={totalTasksToday > 0 ? `${stones.completedTaskCount}/${totalTasksToday}` : "0"}
            fraction={totalTasksToday > 0 ? Math.min(1, stones.completedTaskCount / totalTasksToday) : undefined}
            color={Color.Orange}
            tooltip="Tasks explicitly marked done for today."
          />
          <Widget.Stats.Item
            id="focus"
            title="Focus"
            value={formatDurationMinutes(stones.focusMinutesToday)}
            tooltip="Recorded active focus time today (ended sessions only)."
          />
          <Widget.Stats.Item
            id="stones"
            title="Doing stones"
            value={`${stones.doingCount}/2`}
            fraction={stones.doingCount / 2}
            color={Color.Orange}
            tooltip="Two stones for doing (completed tasks or ended focus sessions). Close your day in Little Monk for the third stone."
          />
          <Widget.Stats.Item
            id="sessions"
            title="Sessions"
            value={String(stones.endedSessionCount)}
            tooltip="Ended deep work sessions started today."
          />
        </>
      ) : null}
    </Widget.Stats>
  );
}
