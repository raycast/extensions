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
import { DateFormatPreference } from "../types";
import { addDaysISO, getTodayISO } from "../utils/date-utils";
import {
  formatTaskCopyText,
  getChecklistProgress,
  getTaskStatusIcon,
  resolveTaskColor,
} from "../utils/format-task";
import { selectSomedayWidgetTasks } from "../utils/widget-data";

type SomedayWidgetPreferences = Preferences & {
  widgetCalendar?: string;
  somedayList?: string;
  layout?: "tiles" | "rows";
};

export default function SomedayTasksWidget() {
  const prefs = getPreferenceValues<SomedayWidgetPreferences>();
  const dateFormat: DateFormatPreference = prefs.dateFormat || "dd/MM/yyyy";
  const isRows = prefs.layout === "rows";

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
    includeSomedayLists: true,
    dateFromOffsetDays: -1,
    dateToOffsetDays: 1,
  });

  const somedayItems = useMemo(
    () =>
      selectSomedayWidgetTasks(tasks, activeCalendar, {
        somedayListQuery: prefs.somedayList,
      }),
    [tasks, activeCalendar, prefs.somedayList],
  );

  const todayISO = getTodayISO();
  const tomorrowISO = addDaysISO(todayISO, 1);

  const cardActions = (
    <WidgetCardActions
      calendarId={activeCalendar?.id}
      dashboardContext={{
        calendarId: activeCalendar?.id,
        datePreset: "someday",
        view: "list",
      }}
      error={error}
      onRefresh={refresh}
      onOpenDashboard={openDashboard}
      onOpenCreateTask={openCreateTask}
    />
  );

  const emptyTitle = error
    ? error.title
    : isOffline
      ? "Offline — No Cached Someday Tasks"
      : "No Someday Tasks";

  const emptySubtitle = error
    ? error.subtitle
    : prefs.somedayList?.trim()
      ? `No pending tasks in "${prefs.somedayList.trim()}".`
      : "Your Someday lists are empty.";

  return (
    <Widget.List
      isLoading={isLoading}
      layout={isRows ? Widget.List.Layout.Rows : Widget.List.Layout.Tiles}
      actions={cardActions}
    >
      {error && somedayItems.length === 0 ? (
        <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      ) : somedayItems.length === 0 ? (
        <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      ) : (
        somedayItems.map(({ task, listName }) => {
          const colorOpt = resolveTaskColor(task.color, customColors);
          const listBadgeColor =
            colorOpt.id !== "blank" ? colorOpt.raycastColor : Color.Purple;
          const checklist = getChecklistProgress(task);

          const accessories: Widget.Accessory[] = [];
          if (checklist) {
            accessories.push({
              text: checklist.label,
              icon: Icon.CheckList,
              tooltip: `${checklist.completed}/${checklist.total} subtasks done`,
            });
          }

          return (
            <Widget.List.Item
              key={task.id}
              id={task.id}
              title={task.text}
              subtitle={{ value: listName, color: listBadgeColor }}
              icon={{
                value: getTaskStatusIcon(task, customColors),
                tooltip: `${listName}${colorOpt.id !== "blank" ? ` • ${colorOpt.label}` : ""}`,
              }}
              accessories={accessories.length > 0 ? accessories : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title="Complete Task"
                    icon={Icon.CheckCircle}
                    onAction={() => toggleTaskCompletion(task)}
                  />
                  <Action
                    title="Open in Tweek Dashboard"
                    icon={Icon.AppWindowList}
                    onAction={() =>
                      openDashboard({
                        calendarId: activeCalendar?.id,
                        datePreset: "someday",
                        somedayListId: task.listId || "all",
                        selectedTaskId: task.id,
                        view: "list",
                      })
                    }
                  />
                  <ActionPanel.Section title="Schedule">
                    <Action
                      title="Schedule for Today"
                      icon={Icon.Calendar}
                      onAction={() => rescheduleTask(task, todayISO, "Today")}
                    />
                    <Action
                      title="Schedule for Tomorrow"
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
