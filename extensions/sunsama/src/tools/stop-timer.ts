import { connectedSession, requireSession } from "../lib/mcp";
import { getActiveTimers, stopTimer } from "../lib/sunsama-client";

type Input = {
  /**
   * The task id, from get-tasks. Leave empty to stop every timer running right
   * now. Parallel tasks can have several running together.
   */
  taskId?: string;
};

/**
 * Stop the running timer, or every one of them when no task is given.
 *
 * Each timer is its own request, so one can fail after another has stopped.
 * The result lists the task ids of both.
 */
export default async function tool(input: Input) {
  const taskId = input.taskId?.trim();

  const session = await connectedSession();
  const active = await getActiveTimers();
  if (active.length === 0) {
    return { stopped: [], reason: "No timer is running." };
  }
  const targets = active.filter((t) => !taskId || t.taskId === taskId);
  if (targets.length === 0) {
    return {
      stopped: [],
      reason: "No timer is running on that task.",
      runningTaskIds: active.map((t) => t.taskId),
    };
  }

  // The timer may be on a subtask, which has to be named to be stopped.
  const stopped: string[] = [];
  const failed: Array<{ taskId: string; error: string }> = [];
  for (const { taskId, subtaskId } of targets) {
    try {
      await requireSession(session);
      await stopTimer(taskId, subtaskId);
      stopped.push(taskId);
    } catch (error) {
      failed.push({
        taskId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (stopped.length === 0) throw new Error(failed[0].error);
  return { stopped, failed };
}
