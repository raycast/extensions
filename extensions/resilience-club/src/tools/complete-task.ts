import { Tool } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { fetchTasks, updateTask } from "../api";
import { refreshMenuBar } from "../menu-bar-refresh";
import { oauthService } from "../oauth";

type Input = {
  /**
   * The id of the task, as returned by the get-today tool. Never guess it.
   */
  taskId: number;
  /**
   * Pass false to reopen a completed task. Leave it out, or pass true, to mark the task as completed.
   */
  completed?: boolean;
};

async function completeTask(input: Input) {
  const task = await updateTask(input.taskId, {
    completedAt: input.completed === false ? null : new Date().toISOString(),
  });

  await refreshMenuBar();

  return { completed: !!task.completedAt, id: task.id, name: task.name };
}

export const confirmation: Tool.Confirmation<Input> = withAccessToken(oauthService)(async (input: Input) => {
  const tasks = await Promise.all([
    fetchTasks({ deadlineScope: "overdue", includeShared: true }),
    fetchTasks({ deadlineScope: "today", includeShared: true }),
  ]);

  const task = tasks.flat().find((currentTask) => currentTask.id === input.taskId);

  return {
    info: [{ name: "Task", value: task?.name ?? `Task ${input.taskId}` }],
    message: input.completed === false ? "Reopen this task?" : "Mark this task as completed?",
  };
});

export default withAccessToken(oauthService)(completeTask);
