import { getPreferenceValues, LaunchProps, useNavigation } from "@raycast/api";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { MonthCalendarView } from "../components/MonthCalendar";
import { TaskList } from "../components/TaskList";
import { useCalendars } from "../hooks/useCalendars";
import { useTasks } from "../hooks/useTasks";
import {
  DashboardLaunchContext,
  DateFilterPreset,
  TaskFilterState,
} from "../types";
import { shouldHideCompletedOnLaunch } from "../utils/widget-data";

/** Classic task-list dashboard (grouped by Overdue / Today / This Week…). */
function TaskListDashboard({
  initialCalendarId,
  initialDatePreset,
  initialSomedayListId,
  initialSelectedTaskId,
  onCalendarChange,
}: {
  initialCalendarId?: string;
  initialDatePreset?: DateFilterPreset;
  initialSomedayListId?: string;
  initialSelectedTaskId?: string;
  onCalendarChange?: (calId: string) => void;
}) {
  const prefs = getPreferenceValues<Preferences>();
  const { push } = useNavigation();

  const {
    calendars,
    customColors,
    activeCalendarId,
    setActiveCalendarId,
    activeCalendar,
    isLoading: isCalendarsLoading,
    isOffline: isCalendarsOffline,
    refreshCalendars,
  } = useCalendars(initialCalendarId);

  const {
    tasks,
    isLoading: isTasksLoading,
    isOffline: isTasksOffline,
    refreshTasks,
    syncTasks,
    createTask,
    bulkCreate,
    updateTask,
    toggleComplete,
    deleteTask,
    selectedTaskIds,
    toggleTaskSelection,
    selectAllVisible,
    clearSelection,
    bulkComplete,
    bulkUpdate,
    bulkDelete,
  } = useTasks({
    calendarId: activeCalendarId,
    calendar: activeCalendar,
    includeSomedayLists: true,
  });

  const [filter, setFilter] = useState<TaskFilterState>(() => ({
    searchText: "",
    calendarId: activeCalendarId,
    datePreset: initialDatePreset || "all",
    colorFilter: "all",
    hideCompleted: shouldHideCompletedOnLaunch(
      Boolean(prefs.hideCompleted),
      tasks,
      initialSelectedTaskId,
    ),
    somedayListId: initialSomedayListId || "all",
  }));

  const checkedInitialSelectedRef = useRef(
    Boolean(
      !initialSelectedTaskId ||
      tasks.some((t) => t.id === initialSelectedTaskId),
    ),
  );

  useEffect(() => {
    if (checkedInitialSelectedRef.current || !initialSelectedTaskId) return;
    const target = tasks.find((t) => t.id === initialSelectedTaskId);
    if (!target) return;

    checkedInitialSelectedRef.current = true;
    if (target.done) {
      setFilter((prev) =>
        prev.hideCompleted ? { ...prev, hideCompleted: false } : prev,
      );
    }
  }, [tasks, initialSelectedTaskId]);

  const handleUpdateFilter = useCallback((patch: Partial<TaskFilterState>) => {
    setFilter((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilter({
      searchText: "",
      calendarId: activeCalendarId,
      datePreset: "all",
      colorFilter: "all",
      hideCompleted: Boolean(prefs.hideCompleted),
      somedayListId: "all",
    });
  }, [activeCalendarId, prefs.hideCompleted]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([refreshCalendars(), refreshTasks()]);
  }, [refreshCalendars, refreshTasks]);

  const handleOpenMonthView = useCallback(() => {
    push(
      <MonthCalendarView
        calendars={calendars}
        initialCalendarId={activeCalendarId}
        customColors={customColors}
      />,
      () => {
        void syncTasks();
      },
    );
  }, [push, calendars, activeCalendarId, customColors, syncTasks]);

  return (
    <TaskList
      calendars={calendars}
      activeCalendarId={activeCalendarId}
      activeCalendar={activeCalendar}
      customColors={customColors}
      tasks={tasks}
      isLoading={isCalendarsLoading || isTasksLoading}
      isOffline={isCalendarsOffline || isTasksOffline}
      filter={filter}
      selectedTaskIds={selectedTaskIds}
      onSelectCalendar={(calId) => {
        setActiveCalendarId(calId);
        onCalendarChange?.(calId);
        handleUpdateFilter({ calendarId: calId, somedayListId: "all" });
      }}
      onUpdateFilter={handleUpdateFilter}
      onResetFilters={handleResetFilters}
      onRefresh={handleRefreshAll}
      onCreateTask={createTask}
      onBulkCreateTasks={bulkCreate}
      onUpdateTask={updateTask}
      onToggleComplete={toggleComplete}
      onDeleteTask={deleteTask}
      onToggleSelectTask={toggleTaskSelection}
      onSelectAllVisible={selectAllVisible}
      onClearSelection={clearSelection}
      onBulkComplete={bulkComplete}
      onBulkUpdate={bulkUpdate}
      onBulkDelete={bulkDelete}
      onOpenMonthView={handleOpenMonthView}
      initialSelectedTaskId={initialSelectedTaskId}
    />
  );
}

/** Monthly calendar as the dashboard's root view (see `defaultToMonthView`). */
function MonthDashboard({
  initialCalendarId,
  onCalendarChange,
  onShowTaskList,
}: {
  initialCalendarId?: string;
  onCalendarChange?: (calId: string) => void;
  onShowTaskList: (calendarId: string) => void;
}) {
  const { calendars, customColors, activeCalendarId, isLoading } =
    useCalendars(initialCalendarId);

  return (
    <MonthCalendarView
      calendars={calendars}
      initialCalendarId={activeCalendarId}
      customColors={customColors}
      isLoadingCalendars={isLoading}
      onCalendarChange={onCalendarChange}
      onShowTaskList={onShowTaskList}
    />
  );
}

export default function DashboardCommand(
  props?: LaunchProps<{ launchContext?: DashboardLaunchContext }>,
) {
  const prefs = getPreferenceValues<Preferences>();
  const ctx = props?.launchContext;
  const [view, setView] = useState<"month" | "list">(
    ctx?.view ?? (prefs.defaultToMonthView ? "month" : "list"),
  );
  const [selectedCalendarId, setSelectedCalendarId] = useState<
    string | undefined
  >(ctx?.calendarId);

  return view === "month" ? (
    <MonthDashboard
      initialCalendarId={selectedCalendarId}
      onCalendarChange={setSelectedCalendarId}
      onShowTaskList={(calId) => {
        setSelectedCalendarId(calId);
        setView("list");
      }}
    />
  ) : (
    <TaskListDashboard
      initialCalendarId={selectedCalendarId}
      initialDatePreset={ctx?.datePreset}
      initialSomedayListId={ctx?.somedayListId}
      initialSelectedTaskId={ctx?.selectedTaskId}
      onCalendarChange={setSelectedCalendarId}
    />
  );
}
