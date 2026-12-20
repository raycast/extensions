import { Tool } from "@raycast/api";
import { call } from "../bearing";

type Input = {
  /** The task id, from find-tasks or get-today. */
  id: string;
  /** The task's title, shown when asking to confirm. */
  title?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Mark this task done in Bearing?",
  info: [{ name: "Task", value: input.title ?? input.id }],
});

/** Marks a Bearing task as done. */
export default (input: Input) => call("complete_task", { id: input.id });
