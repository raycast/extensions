import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  openCommandPreferences,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import React, { useMemo } from "react";
import { WidgetCardActions } from "../components/WidgetSharedActions";
import { useWidgetData } from "../hooks/useWidgetData";
import { WeekStartPreference } from "../types";
import { computeWidgetOverviewStats } from "../utils/widget-data";

type OverviewWidgetPreferences = Preferences & {
  widgetCalendar?: string;
};

export default function TaskOverviewWidget() {
  const prefs = getPreferenceValues<OverviewWidgetPreferences>();
  const weekStartsOn: WeekStartPreference = prefs.weekStartsOn || "Monday";

  const {
    customColors,
    activeCalendar,
    tasks,
    isLoading,
    isOffline,
    error,
    refresh,
    openDashboard,
    openCreateTask,
  } = useWidgetData({
    preferredCalendar: prefs.widgetCalendar,
    includeSomedayLists: true,
  });

  // Reference customColors length only if needed later; avoid unused variable warnings
  void customColors;

  const stats = useMemo(
    () => computeWidgetOverviewStats(tasks, { weekStartsOn }),
    [tasks, weekStartsOn],
  );

  const calendarId = activeCalendar?.id;
  const calendarLabel = activeCalendar?.name || "Tweek";

  const cardActions = (
    <WidgetCardActions
      calendarId={calendarId}
      dashboardContext={{ calendarId, view: "list" }}
      error={error}
      onRefresh={refresh}
      onOpenDashboard={openDashboard}
      onOpenCreateTask={openCreateTask}
    />
  );

  const showEmptyError = Boolean(
    error && tasks.length === 0 && !activeCalendar,
  );

  const makeItemActions = (
    datePreset: "today" | "this_week" | "overdue" | "someday",
    title: string,
  ) => (
    <ActionPanel>
      <Action
        title={`Open ${title} in Dashboard`}
        icon={Icon.AppWindowList}
        onAction={() =>
          openDashboard({
            calendarId,
            datePreset,
            view: "list",
          })
        }
      />
      <Action
        title="Create New Task"
        icon={Icon.Plus}
        onAction={openCreateTask}
      />
      <Action
        title="Refresh Widget"
        icon={Icon.RotateAntiClockwise}
        onAction={refresh}
      />
      <Action
        title="Configure Widget"
        icon={Icon.Gear}
        onAction={openCommandPreferences}
      />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Key}
        onAction={openExtensionPreferences}
      />
    </ActionPanel>
  );

  return (
    <Widget.Stats isLoading={isLoading} actions={cardActions}>
      {showEmptyError ? (
        <Widget.EmptyState title={error!.title} subtitle={error!.subtitle} />
      ) : (
        <>
          <Widget.Stats.Item
            id="today"
            title="Today"
            value={`${stats.todayCompleted}/${stats.todayTotal}`}
            fraction={stats.todayFraction}
            color={Color.Green}
            isStale={isOffline}
            tooltip={`${calendarLabel}: ${stats.todayCompleted} of ${stats.todayTotal} tasks completed today${isOffline ? " (offline cache)" : ""}`}
            actions={makeItemActions("today", "Today")}
          />
          <Widget.Stats.Item
            id="this-week"
            title="This Week"
            value={`${stats.weekCompleted}/${stats.weekTotal}`}
            fraction={stats.weekFraction}
            color={Color.Blue}
            isStale={isOffline}
            tooltip={`${calendarLabel}: ${stats.weekCompleted} of ${stats.weekTotal} tasks completed this week${isOffline ? " (offline cache)" : ""}`}
            actions={makeItemActions("this_week", "This Week")}
          />
          <Widget.Stats.Item
            id="overdue"
            title="Overdue"
            value={String(stats.overdueCount)}
            color={stats.overdueCount > 0 ? Color.Red : Color.SecondaryText}
            isStale={isOffline}
            tooltip={`${stats.overdueCount} overdue pending task${stats.overdueCount === 1 ? "" : "s"}${isOffline ? " (offline cache)" : ""}`}
            actions={makeItemActions("overdue", "Overdue Tasks")}
          />
          <Widget.Stats.Item
            id="someday"
            title="Someday"
            value={String(stats.somedayPendingCount)}
            color={Color.Purple}
            isStale={isOffline}
            tooltip={`${stats.somedayPendingCount} pending task${stats.somedayPendingCount === 1 ? "" : "s"} in Someday lists${isOffline ? " (offline cache)" : ""}`}
            actions={makeItemActions("someday", "Someday Lists")}
          />
        </>
      )}
    </Widget.Stats>
  );
}
