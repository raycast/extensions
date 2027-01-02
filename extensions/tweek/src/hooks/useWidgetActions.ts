import { launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { MutatePromise, showFailureToast } from "@raycast/utils";
import { useCallback } from "react";
import { DashboardLaunchContext, TweekTask } from "../types";
import { isRecurringTask } from "../utils/format-task";
import { complete_task, update_task } from "../utils/tweek-client";
import { patchTaskInCache } from "./useTaskCache";
import { WidgetDataSnapshot } from "./useWidgetData";

export function useWidgetActions(
  mutate: MutatePromise<WidgetDataSnapshot | undefined>,
) {
  const toggleTaskCompletion = useCallback(
    async (task: TweekTask) => {
      const nextDone = !task.done;
      const updateType = isRecurringTask(task) ? "only_this" : undefined;

      try {
        await mutate(complete_task(task.id, nextDone, updateType), {
          optimisticUpdate(current) {
            if (!current) return current;
            return {
              ...current,
              tasks: current.tasks.map((t) =>
                t.id === task.id ? { ...t, done: nextDone } : t,
              ),
            };
          },
          rollbackOnError: true,
          shouldRevalidateAfter: false,
        });
        patchTaskInCache(
          task.id,
          (t) => ({ ...t, done: nextDone }),
          task.calendarId,
        );
        await showToast({
          style: Toast.Style.Success,
          title: nextDone ? "Task Completed" : "Marked Pending",
          message: task.text,
        });
      } catch (err) {
        await showFailureToast(err, { title: "Failed to Update Task" });
      }
    },
    [mutate],
  );

  const rescheduleTask = useCallback(
    async (task: TweekTask, targetDateISO: string, label?: string) => {
      const updateType = isRecurringTask(task) ? "only_this" : undefined;

      try {
        await mutate(
          update_task(
            task.id,
            {
              date: targetDateISO,
              ...(task.listId ? { listId: null } : {}),
            },
            updateType,
          ),
          {
            optimisticUpdate(current) {
              if (!current) return current;
              return {
                ...current,
                tasks: current.tasks.map((t) =>
                  t.id === task.id
                    ? {
                        ...t,
                        date: targetDateISO,
                        listId: task.listId ? null : t.listId,
                      }
                    : t,
                ),
              };
            },
            rollbackOnError: true,
            shouldRevalidateAfter: false,
          },
        );
        patchTaskInCache(
          task.id,
          (t) => ({
            ...t,
            date: targetDateISO,
            listId: task.listId ? null : t.listId,
          }),
          task.calendarId,
        );
        await showToast({
          style: Toast.Style.Success,
          title: label ? `Scheduled for ${label}` : "Task Rescheduled",
          message: task.text,
        });
      } catch (err) {
        await showFailureToast(err, { title: "Failed to Reschedule Task" });
      }
    },
    [mutate],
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
        await showFailureToast(err, { title: "Could Not Open Dashboard" });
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
      await showFailureToast(err, { title: "Could Not Open Create Task" });
    }
  }, []);

  return {
    toggleTaskCompletion,
    rescheduleTask,
    openDashboard,
    openCreateTask,
  };
}
