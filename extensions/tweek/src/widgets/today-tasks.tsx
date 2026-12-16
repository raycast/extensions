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
import {
  DateFormatPreference,
  TodayWidgetScope,
  WeekStartPreference,
} from "../types";
import {
  addDaysISO,
  formatRelativeTaskDate,
  getTodayISO,
  isOverdue,
} from "../utils/date-utils";
import {
  formatTaskCopyText,
  getChecklistProgress,
  getTaskStatusIcon,
  isRecurringTask,
  resolveTaskColor,
} from "../utils/format-task";
import { selectTodayWidgetTasks } from "../utils/widget-data";

type TodayWidgetPreferences = Preferences & {
  widgetCalendar?: string;
  scope?: TodayWidgetScope;
  layout?: "rows" | "tiles";
  showCompleted?: boolean;
};

export default function TodayTasksWidget() {
  const prefs = getPreferenceValues<TodayWidgetPreferences>();
  const dateFormat: DateFormatPreference = prefs.dateFormat || "dd/MM/yyyy";
  const weekStartsOn: WeekStartPreference = prefs.weekStartsOn || "Monday";
  const scope: TodayWidgetScope = prefs.scope || "today_and_overdue";
  const isTiles = prefs.layout === "tiles";
  const showCompleted = Boolean(prefs.showCompleted);

  const {
    customColors,
    activeCalendar,
    tasks,
    isLoading,
    isOffline,
    error,
    refresh,
    toggleTaskCompletion,
    rescheduleTask,
    openDashboard,
    openCreateTask,
  } = useWidgetData({
    preferredCalendar: prefs.widgetCalendar,
    includeSomedayLists: false,
  });

  const visibleTasks = useMemo(
    () =>
      selectTodayWidgetTasks(tasks, {
        scope,
        showCompleted,
        weekStartsOn,
      }),
    [tasks, scope, showCompleted, weekStartsOn],
  );

  const todayISO = getTodayISO();
  const tomorrowISO = addDaysISO(todayISO, 1);

  const cardActions = (
    <WidgetCardActions
      calendarId={activeCalendar?.id}
      dashboardContext={{
        calendarId: activeCalendar?.id,
        datePreset: scope === "this_week" ? "this_week" : "today",
        view: "list",
      }}
      error={error}
      onRefresh={refresh}
      onOpenDashboard={openDashboard}
      onOpenCreateTask={openCreateTask}
    />
  );

  const emptyStateTitle = error
    ? error.title
    : isOffline
      ? "Offline — No Cached Tasks"
      : "All Clear!";

  const emptyStateSubtitle = error
    ? error.subtitle
    : scope === "today_only"
      ? "No tasks scheduled for today."
      : "No overdue or upcoming tasks in this view.";

  return (
    <Widget.List
      isLoading={isLoading}
      layout={isTiles ? Widget.List.Layout.Tiles : Widget.List.Layout.Rows}
      actions={cardActions}
    >
      {error && visibleTasks.length === 0 ? (
        <Widget.EmptyState
          title={emptyStateTitle}
          subtitle={emptyStateSubtitle}
        />
      ) : visibleTasks.length === 0 ? (
        <Widget.EmptyState
          title={emptyStateTitle}
          subtitle={emptyStateSubtitle}
        />
      ) : (
        visibleTasks.map((task) => {
          const overdue = isOverdue(task.date, task.done);
          const dateLabel = formatRelativeTaskDate(task.date, dateFormat);
          const dateColor = overdue
            ? Color.Red
            : task.date === todayISO
              ? Color.Green
              : Color.SecondaryText;

          const colorOpt = resolveTaskColor(task.color, customColors);
          const checklist = getChecklistProgress(task);
          const recurring = isRecurringTask(task);

          const accessories: Widget.Accessory[] = [];
          if (checklist) {
            accessories.push({
              text: checklist.label,
              icon: Icon.CheckList,
              tooltip: `${checklist.completed}/${checklist.total} subtasks done`,
            });
          }
          if (recurring) {
            accessories.push({
              icon: { source: Icon.Repeat, tintColor: Color.SecondaryText },
              tooltip: "Recurring task",
            });
          }
          if (!isTiles) {
            accessories.push({
              text: { value: dateLabel, color: dateColor },
              icon: overdue
                ? { source: Icon.ExclamationMark, tintColor: Color.Red }
                : undefined,
              tooltip: isOffline ? "Offline cache" : undefined,
            });
          } else if (colorOpt.id !== "blank") {
            accessories.push({
              icon: {
                source: Icon.CircleFilled,
                tintColor: colorOpt.raycastColor,
              },
              tooltip: colorOpt.label,
            });
          }

          return (
            <Widget.List.Item
              key={task.id}
              id={task.id}
              title={task.text}
              subtitle={
                isTiles ? { value: dateLabel, color: dateColor } : undefined
              }
              icon={{
                value: getTaskStatusIcon(task, customColors),
                tooltip: `${dateLabel}${colorOpt.id !== "blank" ? ` • ${colorOpt.label}` : ""}`,
              }}
              accessories={accessories.length > 0 ? accessories : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title={task.done ? "Mark as Pending" : "Complete Task"}
                    icon={task.done ? Icon.Circle : Icon.CheckCircle}
                    onAction={() => toggleTaskCompletion(task)}
                  />
                  <Action
                    title="Open in Tweek Dashboard"
                    icon={Icon.AppWindowList}
                    onAction={() =>
                      openDashboard({
                        calendarId: activeCalendar?.id,
                        selectedTaskId: task.id,
                        view: "list",
                      })
                    }
                  />
                  <ActionPanel.Section title="Reschedule">
                    {task.date !== todayISO && (
                      <Action
                        title="Move to Today"
                        icon={Icon.Calendar}
                        onAction={() => rescheduleTask(task, todayISO, "Today")}
                      />
                    )}
                    <Action
                      title="Postpone to Tomorrow"
                      icon={Icon.ArrowRight}
                      onAction={() =>
                        rescheduleTask(task, tomorrowISO, "Tomorrow")
                      }
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action
                      title="Create New Task"
                      icon={Icon.Plus}
                      onAction={openCreateTask}
                    />
                    <Action.CopyToClipboard
                      title="Copy Task"
                      content={formatTaskCopyText(task, dateFormat)}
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
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })
      )}
    </Widget.List>
  );
}
