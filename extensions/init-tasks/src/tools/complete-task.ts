import { Tool } from "@raycast/api";
import { request, Todo } from "../api";

type Input = {
  /** The task's id, from get-tasks or search-tasks. */
  id: string;
  /** For a repeating task, the date to complete, yyyy-MM-dd. Leave it out for the current date. */
  date?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const todo = await request<Todo>("GET", `/todos/${encodeURIComponent(input.id)}`);
  return {
    message: "Complete this task?",
    info: [
      { name: "Task", value: todo.title },
      { name: "Date", value: input.date },
    ],
  };
};

/** Marks a task in init.Tasks as done. */
export default async function tool(input: Input) {
  const todo = await request<Todo>("POST", `/todos/${encodeURIComponent(input.id)}/complete`, {
    body: input.date ? { occurrenceDate: input.date } : {},
  });
  return { id: input.id, title: todo?.title, done: true };
}
