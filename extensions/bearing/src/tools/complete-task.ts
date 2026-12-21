import { Tool } from "@raycast/api";
import { call, titleOf } from "../bearing";

type Input = {
  /** The task id, from find-tasks or get-today. */
  id: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Mark this task done in Bearing?",
  info: [{ name: "Task", value: await titleOf(input.id) }],
});

/** Marks a Bearing task as done. */
export default (input: Input) => call("complete_task", { id: input.id });
