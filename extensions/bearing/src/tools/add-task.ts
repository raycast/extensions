import { Tool } from "@raycast/api";
import { call } from "../bearing";

type Input = {
  /** The task in plain words. Bearing reads a due date and class out of it, like "essay due Friday". */
  text: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Add this task to Bearing?",
  info: [{ name: "Task", value: input.text }],
});

/** Adds a task to Bearing. */
export default (input: Input) => call("add_task", { title: input.text, typed: true });
