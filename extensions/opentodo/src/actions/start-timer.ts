import { Alert, confirmAlert } from "@raycast/api";
import type { OpenTodoClient } from "../api/client";
import type { Task } from "../api/types";
import type { OptimisticMutator } from "../hooks/useOpenTodoData";

type TimerClient = Pick<OpenTodoClient, "getRunningTimeEntry" | "startTimer">;
const pending = new WeakSet<TimerClient>();

// Starting a timer implicitly stops the account's current timer, which may
// be hidden by a workspace filter. Never show another workspace's task name.
export async function startTimerForTask(
  client: TimerClient,
  task: Pick<Task, "id" | "title">,
  mutate?: OptimisticMutator,
) {
  if (pending.has(client)) return false;
  pending.add(client);
  try {
    const { entry } = await client.getRunningTimeEntry({ beforeStart: true });
    if (entry?.taskId === task.id) {
      throw new Error("A timer is already running on this task.");
    }
    if (entry) {
      const replace = await confirmAlert({
        title: "Switch Timers?",
        message:
          "Another OpenTodo timer is running. Starting this timer will stop the current one.",
        primaryAction: {
          title: "Switch Timers",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!replace) return false;

      // Consent only applies to the timer that was running before the prompt.
      const { entry: current } = await client.getRunningTimeEntry({
        beforeStart: true,
      });
      if (
        current?.id !== entry.id ||
        current.taskId !== entry.taskId ||
        current.startedAt !== entry.startedAt
      ) {
        throw new Error("The running timer changed. Refresh and try again.");
      }
    }

    const request = client.startTimer(task.id);
    if (mutate) {
      const startedAt = Date.now();
      const runningEntry = {
        id: `temp-timer-${startedAt}`,
        taskId: task.id,
        taskTitle: task.title,
        startedAt,
        endedAt: null,
      };
      await mutate(request, (prev) => ({ ...prev, runningEntry }), {
        commitUpdater: (prev, saved) => ({ ...prev, runningEntry: saved }),
      });
    } else {
      await request;
    }
    return true;
  } finally {
    pending.delete(client);
  }
}
