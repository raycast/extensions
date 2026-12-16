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
import { useWidgetActions } from "../hooks/useWidgetActions";
import { useWidgetData } from "../hooks/useWidgetData";
import { DashboardLaunchContext } from "../types";
import { computeActivityTrendSeries } from "../utils/widget-data";

export default function ActivityTrendWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.ActivityTrend>();

  const {
    activeCalendar,
    tasks,
    hasData,
    isLoading,
    isOffline,
    error,
    refresh,
    mutate,
  } = useWidgetData({
    preferredCalendar: prefs.widgetCalendar,
    includeSomedayLists: false,
    dateFromOffsetDays: -14,
    dateToOffsetDays: 7,
  });

  const { openDashboard, openCreateTask } = useWidgetActions(mutate);

  const series = useMemo(
    () => computeActivityTrendSeries(tasks, { dailyGoal: prefs.dailyGoal }),
    [tasks, prefs.dailyGoal],
  );

  const calendarId = activeCalendar?.id;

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

  const emptyTitle = error ? error.title : "No Activity Data";
  const emptySubtitle = error
    ? error.subtitle
    : "No Tweek activity data available.";

  const makeChartActions = (title: string, context: DashboardLaunchContext) => (
    <ActionPanel>
      <Action
        title={title}
        icon={Icon.AppWindowList}
        onAction={() => openDashboard(context)}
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

  const completedAccessories: Widget.Accessory[] = [
    {
      text: {
        value: `${series.totalCompleted14d} done`,
        color: Color.Green,
      },
      tooltip: isOffline ? "Offline cache" : "Total completed in last 14 days",
    },
  ];
  if (series.dailyGoal > 0) {
    completedAccessories.push({
      text: `goal ${series.dailyGoal}/d`,
      tooltip: `Daily goal: ${series.dailyGoal} completed tasks`,
    });
  }

  return (
    <Widget.Charts isLoading={isLoading} actions={cardActions}>
      <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      {hasData && (
        <>
          <Widget.Charts.Item
            id="completed-14d"
            title="Completed (14d)"
            points={series.completed14dPoints}
            min={0}
            color={Color.Green}
            referenceLine={series.dailyGoal > 0 ? series.dailyGoal : undefined}
            accessories={completedAccessories}
            actions={makeChartActions("Open Tweek Dashboard", {
              calendarId,
              view: "list",
            })}
          />
          <Widget.Charts.Item
            id="upcoming-7d"
            title="Next 7 Days"
            points={series.upcoming7dPoints}
            min={0}
            color={Color.Blue}
            accessories={[
              {
                text: {
                  value: `${series.totalUpcoming7d} tasks`,
                  color: Color.Blue,
                },
                tooltip: `${series.pendingUpcoming7d} pending over the next 7 days`,
              },
              {
                text: `today ${series.todayTotal}`,
              },
            ]}
            actions={makeChartActions("Open Monthly Calendar", {
              calendarId,
              view: "month",
            })}
          />
          <Widget.Charts.Item
            id="completion-rate-14d"
            title="Completion Rate"
            points={series.completionRate14dPoints}
            min={0}
            max={100}
            color={Color.Purple}
            referenceLine={100}
            accessories={[
              {
                text:
                  series.averageCompletionRate14d !== null
                    ? `${series.averageCompletionRate14d}% avg`
                    : "no tasks",
              },
              {
                text: "goal 100%",
              },
            ]}
            actions={makeChartActions("Open This Week", {
              calendarId,
              datePreset: "this_week",
              view: "list",
            })}
          />
        </>
      )}
    </Widget.Charts>
  );
}
