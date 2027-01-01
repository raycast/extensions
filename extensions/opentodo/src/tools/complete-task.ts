import { Tool } from "@raycast/api";
import { getOpenTodoClient } from "../api/instance";
import { safeText } from "../lib/e2ee";

type Input = {
  /** ID of the task to complete or reopen */
  taskId: string;
  /** Set true to reopen a completed task instead of completing it */
  reopen?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `${input.reopen ? "Reopen" : "Complete"} OpenTodo task ${input.taskId}?`,
});

export default async function completeTaskTool(input: Input) {
  const updated = await getOpenTodoClient().updateTask(input.taskId, {
    completed_at: input.reopen ? null : Date.now(),
  });
  return {
    id: updated.id,
    title: safeText(updated.title),
    completed: Boolean(updated.completed_at),
  };
}
