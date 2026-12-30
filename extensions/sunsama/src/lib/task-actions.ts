import { Alert, Color, confirmAlert, Icon, popToRoot } from "@raycast/api";
import { MutatePromise } from "@raycast/utils";
import {
  alignWithObjective,
  completeTask,
  DayTasks,
  deleteTask,
  forgetChannels,
  reorderDay,
  rescheduleTask,
  setDailyPriority,
  setParallel,
  startTimer,
  stopTimer,
  uncompleteTask,
} from "./sunsama-client";
import { runWithToast } from "./errors";
import { signOut } from "./mcp";
import { PRIORITIES } from "./priority";
import { DailyPriority, Objective, Task } from "./types";
import { moveToDay } from "./week";

export type TaskActions = ReturnType<typeof taskActions>;

/**
 * Everything a task row can do, shared by the day and week lists. Both cache
 * their tasks as a list of days, so one set of optimistic updates fits both.
 */
export function taskActions(
  mutate: MutatePromise<DayTasks[] | undefined>,
  revalidateTimer: () => void,
) {
  /**
   * Run a mutation behind a toast. `optimistic` applies the change to the
   * cached day straight away so the list reacts immediately instead of waiting
   * on the refetch, which takes a couple of seconds. `mutate` rolls the change
   * back automatically if the request fails, and revalidates once it lands.
   */
  async function run(
    labels: { pending: string; success: string; failure: string },
    action: () => Promise<unknown>,
    optimistic?: (days: DayTasks[]) => DayTasks[],
  ) {
    const ok = await runWithToast(labels, () =>
      mutate(
        action(),
        optimistic
          ? { optimisticUpdate: (d) => (d ? optimistic(d) : d) }
          : undefined,
      ),
    );
    if (ok) revalidateTimer();
  }

  /** Replace one task wherever it is cached. */
  const patchTask =
    (id: string, change: (task: Task) => Task) => (days: DayTasks[]) =>
      days.map((d) => ({
        ...d,
        tasks: d.tasks.map((t) => (t.id === id ? change(t) : t)),
      }));

  /** Drop a task from the cached days entirely. */
  const dropTask = (id: string) => (days: DayTasks[]) =>
    days.map((d) => ({
      ...d,
      tasks: d.tasks.filter((t) => t.id !== id),
      allIds: d.allIds.filter((taskId) => taskId !== id),
    }));

  async function onComplete(task: Task) {
    await run(
      {
        pending: "Completing…",
        success: "Task completed",
        failure: "Failed to complete task",
      },
      () => completeTask(task.id),
      patchTask(task.id, (t) => ({ ...t, completed: true })),
    );
  }

  async function onReopen(task: Task) {
    await run(
      {
        pending: "Reopening…",
        success: "Marked incomplete",
        failure: "Failed to mark task incomplete",
      },
      () => uncompleteTask(task.id),
      patchTask(task.id, (t) => ({ ...t, completed: false })),
    );
  }

  async function onSetParallel(task: Task, parallel: boolean) {
    await run(
      {
        pending: "Saving…",
        success: parallel ? "Set to Parallel" : "Set to Focused",
        failure: "Failed to change focus mode",
      },
      () => setParallel(task.id, parallel),
      patchTask(task.id, (t) => ({ ...t, parallel })),
    );
  }

  async function onSetPriority(task: Task, priority: DailyPriority | null) {
    await run(
      {
        pending: "Saving…",
        success: priority
          ? `Priority set to ${PRIORITIES[priority].title}`
          : "Priority cleared",
        failure: "Failed to set priority",
      },
      () => setDailyPriority(task.id, priority),
      patchTask(task.id, (t) => ({ ...t, priority: priority ?? undefined })),
    );
  }

  async function onAlign(task: Task, objective: Objective | null) {
    await run(
      {
        pending: "Saving…",
        success: objective
          ? `Linked to ${objective.title}`
          : "Unlinked from objective",
        failure: "Failed to change objective",
      },
      () => alignWithObjective(task.id, objective?.id ?? null),
      patchTask(task.id, (t) => ({ ...t, objectiveId: objective?.id })),
    );
  }

  async function onStartTimer(task: Task) {
    await run(
      {
        pending: "Starting timer…",
        success: "Timer started",
        failure: "Failed to start timer",
      },
      () => startTimer(task.id),
    );
  }

  async function onStopTimer(task: Task) {
    // The running timer may be the task's own or one of its subtasks (e.g.
    // started from the Sunsama web app). Stop whichever is actually running.
    const runningSubtask = task.ownTimerRunning
      ? undefined
      : task.subtasks.find((s) => s.isRunning);
    await run(
      {
        pending: "Stopping timer…",
        success: "Timer stopped",
        failure: "Failed to stop timer",
      },
      () => stopTimer(task.id, runningSubtask?.id),
    );
  }

  /** Apply a reordered id list for the day (ids in display order). */
  async function applyOrder(day: string, ids: string[], success: string) {
    await run(
      { pending: "Moving…", success, failure: "Failed to move task" },
      () => reorderDay(day, ids),
      (days) =>
        days.map((d) =>
          d.day === day
            ? {
                ...d,
                allIds: ids,
                tasks: [...d.tasks].sort(
                  (a, b) => ids.indexOf(a.id) - ids.indexOf(b.id),
                ),
              }
            : d,
        ),
    );
  }

  /** `visible` is the day's tasks as displayed; `day` carries the full order. */
  async function onMove(
    task: Task,
    direction: -1 | 1,
    day: DayTasks,
    visible: Task[],
  ) {
    // Take the adjacent visible task's slot, positioned within the full day
    // order so hidden tasks keep their places.
    const visibleIndex = visible.findIndex((t) => t.id === task.id);
    const neighbor = visible[visibleIndex + direction];
    if (!neighbor) return;

    const ids = [...day.allIds];
    const from = ids.indexOf(task.id);
    const to = ids.indexOf(neighbor.id);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, task.id);
    await applyOrder(day.day, ids, "Task moved");
  }

  async function onMoveTo(task: Task, edge: "top" | "bottom", day: DayTasks) {
    const ids = day.allIds.filter((id) => id !== task.id);
    if (edge === "top") ids.unshift(task.id);
    else ids.push(task.id);
    await applyOrder(
      day.day,
      ids,
      edge === "top" ? "Moved to top" : "Moved to bottom",
    );
  }

  /** Snooze a task to another day. `target` is YYYY-MM-DD. */
  async function onSnooze(task: Task, target: string, label: string) {
    await run(
      {
        pending: "Snoozing…",
        success: `Snoozed to ${label}`,
        failure: "Failed to snooze task",
      },
      () => rescheduleTask(task.id, target),
      (days) => moveToDay(days, task.id, target),
    );
  }

  /** Clear stored credentials so the next run re-runs the sign-in flow. */
  async function onSignOut() {
    const confirmed = await confirmAlert({
      title: "Sign out of Sunsama?",
      message:
        "Stored credentials are removed. The next command run will ask you to sign in again.",
      icon: { source: Icon.Logout, tintColor: Color.Red },
      primaryAction: {
        title: "Sign Out",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    // Not `run`, whose reload would open the sign-in page again right away.
    const ok = await runWithToast(
      {
        pending: "Signing out…",
        success: "Signed out",
        failure: "Failed to sign out",
      },
      // Drop the stored channels too, so signing in as someone else doesn't
      // inherit this account's list.
      async () => {
        await signOut();
        await forgetChannels();
      },
    );
    if (ok) await popToRoot();
  }

  async function onDelete(task: Task) {
    const confirmed = await confirmAlert({
      title: "Delete task?",
      message: task.title,
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    await run(
      {
        pending: "Deleting…",
        success: "Task deleted",
        failure: "Failed to delete task",
      },
      () => deleteTask(task.id),
      dropTask(task.id),
    );
  }

  return {
    run,
    onComplete,
    onReopen,
    onSetParallel,
    onSetPriority,
    onAlign,
    onStartTimer,
    onStopTimer,
    onMove,
    onMoveTo,
    onSnooze,
    onSignOut,
    onDelete,
  };
}
