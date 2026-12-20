import { Action, Tool } from "@raycast/api";
import { findTaskById, removeTask, toolContext, withoutWaitingTag } from "../api/aiTools.service";

type Input = {
  /** Task id from get-tasks. */
  id: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const task = await findTaskById(await toolContext(), input.id);
  return {
    style: Action.Style.Destructive,
    message: `Delete "${withoutWaitingTag(task.title)}" and its notes from ${task.note}?`,
  };
};

/** Delete a task and its notes from its Markdown note. Prefer update-task with status "completed" or "cancelled" unless the user asks to delete. */
export default async function tool(input: Input) {
  return removeTask(await toolContext(), input.id);
}
