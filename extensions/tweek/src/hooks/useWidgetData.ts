import {
  getPreferenceValues,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DashboardLaunchContext,
  TweekCalendar,
  TweekCustomColor,
  TweekTask,
} from "../types";
import { addDaysISO, getTodayISO } from "../utils/date-utils";
import { isRecurringTask } from "../utils/format-task";
import {
  complete_task,
  list_calendars,
  list_colors,
  list_tasks,
  TweekApiError,
  update_task,
} from "../utils/tweek-client";
import { resolveDefaultCalendar } from "./useCalendars";
import {
  getCachedCalendars,
  getCachedColors,
  getCachedTasks,
  invalidateTaskCache,
  setCachedCalendars,
  setCachedColors,
  setCachedTasks,
} from "./useTaskCache";

export interface WidgetErrorState {
  title: string;
  subtitle: string;
  isAuthError: boolean;
}

export interface UseWidgetDataOptions {
  preferredCalendar?: string;
  includeSomedayLists?: boolean;
  dateFromOffsetDays?: number;
  dateToOffsetDays?: number;
}

export function useWidgetData(options: UseWidgetDataOptions = {}) {
  const {
    preferredCalendar,
    includeSomedayLists = false,
    dateFromOffsetDays = -14,
    dateToOffsetDays = 21,
  } = options;

  const prefs = getPreferenceValues<Preferences>();
  const todayISO = getTodayISO();
  const dateFrom = addDaysISO(todayISO, dateFromOffsetDays);
  const dateTo = addDaysISO(todayISO, dateToOffsetDays);
  const cacheScope = `${dateFrom}_${dateTo}_${includeSomedayLists ? "withLists" : "datedOnly"}`;
  const effectiveCalendarQuery =
    preferredCalendar?.trim() || prefs.defaultCalendar;

  const [calendars, setCalendars] = useState<TweekCalendar[]>([]);
  const [customColors, setCustomColors] = useState<TweekCustomColor[]>([]);
  const [activeCalendar, setActiveCalendar] = useState<
    TweekCalendar | undefined
  >(undefined);
  const [tasks, setTasks] = useState<TweekTask[]>([]);
  // Must stay `true` until initial fetch settles so Raycast snapshots complete data.
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [error, setError] = useState<WidgetErrorState | null>(null);

  const isMountedRef = useRef<boolean>(true);
  const fetchIdRef = useRef<number>(0);

  const loadData = useCallback(
    async (forceRefresh = false) => {
      const fetchId = ++fetchIdRef.current;
      setIsLoading(true);
      setError(null);

      let resolvedCalendar: TweekCalendar | undefined;

      try {
        let loadedCalendars = !forceRefresh ? getCachedCalendars(false) : null;
        let loadedColors = !forceRefresh ? getCachedColors(false) : null;

        if (!loadedCalendars || loadedCalendars.length === 0) {
          const [fetchedCalendars, fetchedColors] = await Promise.all([
            list_calendars(),
            list_colors(),
          ]);
          loadedCalendars = fetchedCalendars;
          loadedColors = fetchedColors;
          setCachedCalendars(fetchedCalendars);
          setCachedColors(fetchedColors);
        } else if (!loadedColors) {
          loadedColors = await list_colors().catch(() => []);
          setCachedColors(loadedColors);
        }

        if (!isMountedRef.current || fetchId !== fetchIdRef.current) return;

        setCalendars(loadedCalendars);
        setCustomColors(loadedColors || []);

        resolvedCalendar = resolveDefaultCalendar(
          loadedCalendars,
          effectiveCalendarQuery,
        );
        setActiveCalendar(resolvedCalendar);

        if (!resolvedCalendar) {
          setTasks([]);
          setIsOffline(false);
          setError({
            title: "No Tweek Calendars Found",
            subtitle: "Create a calendar in Tweek to see tasks here.",
            isAuthError: false,
          });
          return;
        }

        const datedPromise = list_tasks({
          calendarId: resolvedCalendar.id,
          dateFrom,
          dateTo,
          expand: true,
        });

        const visibleLists = includeSomedayLists
          ? resolvedCalendar.lists.filter((l) => !l.hidden && !l.webHidden)
          : [];

        const somedayPromises = visibleLists.map((list) =>
          list_tasks({
            calendarId: resolvedCalendar!.id,
            listId: list.id,
            expand: false,
          }).catch(() => ({
            data: [] as TweekTask[],
            nextDocId: null,
          })),
        );

        const [datedResult, ...somedayResults] = await Promise.all([
          datedPromise,
          ...somedayPromises,
        ]);

        if (!isMountedRef.current || fetchId !== fetchIdRef.current) return;

        const mergedMap = new Map<string, TweekTask>();
        for (const t of datedResult.data) {
          mergedMap.set(t.id, t);
        }
        for (const sr of somedayResults) {
          for (const t of sr.data) {
            mergedMap.set(t.id, t);
          }
        }

        const mergedTasks = Array.from(mergedMap.values());
        setTasks(mergedTasks);
        setCachedTasks(resolvedCalendar.id, mergedTasks, cacheScope);
        setIsOffline(false);
      } catch (err) {
        if (!isMountedRef.current || fetchId !== fetchIdRef.current) return;

        // Fall back to stale cache silently (no showToast during background snapshot!)
        const staleCals = getCachedCalendars(true);
        const fallbackCal =
          resolvedCalendar ||
          (staleCals
            ? resolveDefaultCalendar(staleCals, effectiveCalendarQuery)
            : undefined);
        const staleTasks = fallbackCal
          ? getCachedTasks(fallbackCal.id, cacheScope, true)
          : null;

        if (fallbackCal && staleTasks) {
          setCalendars(staleCals || [fallbackCal]);
          setActiveCalendar(fallbackCal);
          setCustomColors(getCachedColors(true) || []);
          setTasks(staleTasks.tasks);
          setIsOffline(true);
          setError(null);
        } else {
          const isAuthError =
            err instanceof TweekApiError && err.isUnauthorized;
          const message =
            err instanceof Error ? err.message : "Failed to load Tweek data.";
          setError({
            title: isAuthError
              ? "Tweek API Key Required"
              : "Unable to Load Tweek",
            subtitle: isAuthError
              ? "Open extension preferences to set your Personal API Key."
              : message,
            isAuthError,
          });
        }
      } finally {
        if (isMountedRef.current && fetchId === fetchIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [cacheScope, dateFrom, dateTo, effectiveCalendarQuery, includeSomedayLists],
  );

  useEffect(() => {
    isMountedRef.current = true;
    void loadData(false);
    return () => {
      isMountedRef.current = false;
    };
  }, [loadData]);

  const toggleTaskCompletion = useCallback(
    async (task: TweekTask) => {
      const nextDone = !task.done;
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, done: nextDone } : t)),
      );

      try {
        const updateType = isRecurringTask(task) ? "only_this" : undefined;
        await complete_task(task.id, nextDone, updateType);
        invalidateTaskCache(task.calendarId);
        await showToast({
          style: Toast.Style.Success,
          title: nextDone ? "Task Completed" : "Marked Pending",
          message: task.text,
        });
        await loadData(true);
      } catch (err) {
        await loadData(true);
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to Update Task",
          message: err instanceof Error ? err.message : "Unknown error",
        });
      }
    },
    [loadData],
  );

  const rescheduleTask = useCallback(
    async (task: TweekTask, targetDateISO: string, label?: string) => {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                date: targetDateISO,
                listId: task.listId ? null : t.listId,
              }
            : t,
        ),
      );

      try {
        const updateType = isRecurringTask(task) ? "only_this" : undefined;
        await update_task(
          task.id,
          {
            date: targetDateISO,
            ...(task.listId ? { listId: null } : {}),
          },
          updateType,
        );
        invalidateTaskCache(task.calendarId);
        await showToast({
          style: Toast.Style.Success,
          title: label ? `Scheduled for ${label}` : "Task Rescheduled",
          message: task.text,
        });
        await loadData(true);
      } catch (err) {
        await loadData(true);
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to Reschedule Task",
          message: err instanceof Error ? err.message : "Unknown error",
        });
      }
    },
    [loadData],
  );

  const openDashboard = useCallback(
    async (context?: DashboardLaunchContext) => {
      try {
        await launchCommand({
          name: "dashboard",
          type: LaunchType.UserInitiated,
          context,
        });
      } catch (err) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could Not Open Dashboard",
          message:
            err instanceof Error
              ? err.message
              : "Make sure Tweek Dashboard is enabled.",
        });
      }
    },
    [],
  );

  const openCreateTask = useCallback(async () => {
    try {
      await launchCommand({
        name: "create-task",
        type: LaunchType.UserInitiated,
      });
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Open Create Task",
        message:
          err instanceof Error
            ? err.message
            : "Make sure Create Task command is enabled.",
      });
    }
  }, []);

  return {
    calendars,
    customColors,
    activeCalendar,
    tasks,
    isLoading,
    isOffline,
    error,
    refresh: () => loadData(true),
    toggleTaskCompletion,
    rescheduleTask,
    openDashboard,
    openCreateTask,
  };
}
