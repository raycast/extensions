import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import { formatDurationMinutes, formatElapsedMs } from "../lib/dates";
import { requireWritableText, safeText } from "../lib/e2ee";

type Input = {
  /** Action: status (check running timer), start (start on taskId), or stop (stop running timer) */
  action: "status" | "start" | "stop";
  /** Required when action is "start" */
  taskId?: string;
  /** Optional note for the time entry */
  note?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  if (input.action === "status") return undefined;
  return {
    message:
      input.action === "stop"
        ? "Stop the currently running OpenTodo timer?"
        : `Start OpenTodo timer on task ${input.taskId}? This will stop any running timer.`,
  };
};

export default async function manageTimerTool(input: Input) {
  const client = getOpenTodoClient();
  if (input.action === "status") {
    const { entry } = await client.getRunningTimeEntry();
    if (!entry) return { running: false };
    return {
      running: true,
      taskId: entry.taskId,
      taskTitle: safeText(entry.taskTitle),
      elapsed: formatElapsedMs(Date.now() - entry.startedAt),
      focus: entry.focus ?? null,
    };
  }
  if (input.action === "stop") {
    const stopped = await client.stopTimer("current");
    const mins =
      stopped.minutes ??
      Math.max(
        1,
        Math.round(
          ((stopped.endedAt ?? Date.now()) - stopped.startedAt) / 60_000,
        ),
      );
    return {
      stopped: true,
      taskId: stopped.taskId,
      logged: formatDurationMinutes(mins),
    };
  }
  if (!input.taskId) {
    throw new Error("taskId is required when action is 'start'");
  }
  if (input.note) requireWritableText(await client.getMe());
  await client.getRunningTimeEntry({ beforeStart: true });
  const started = await client.startTimer(input.taskId, input.note);
  return { started: true, entryId: started.id, taskId: started.taskId };
}
