import { Tool } from "@raycast/api";
import { request, Todo } from "../api";

type Input = {
  /** The task's id, from get-tasks or search-tasks. */
  id: string;
  /** For a repeating task, the date this change is about, yyyy-MM-dd. Leave it out for the current date. */
  occurrenceDate?: string;
  /** A new title. */
  title?: string;
  /** A new day to do it, yyyy-MM-dd, or "none" to remove the date. */
  date?: string;
  /** A new deadline, yyyy-MM-dd, or "none" to remove it. */
  deadline?: string;
  /** New notes, in Markdown. They replace the old notes. */
  notes?: string;
  /** New tag names. They replace the old tags. */
  tags?: string[];
  /** A new priority, or "none". */
  priority?: "low" | "medium" | "high" | "none";
};

const clear = (value: string | undefined) => (value === undefined ? undefined : value === "none" ? null : value);

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const todo = await request<Todo>("GET", `/todos/${encodeURIComponent(input.id)}`);
  return {
    message: "Change this task?",
    info: [
      { name: "Task", value: todo.title },
      { name: "New title", value: input.title },
      { name: "Date", value: input.date },
      { name: "Deadline", value: input.deadline },
      { name: "Tags", value: input.tags?.join(", ") },
      { name: "Priority", value: input.priority },
      { name: "Notes", value: input.notes === undefined ? undefined : "Replaced" },
    ],
  };
};

/** Changes a task in init.Tasks: its title, date, deadline, notes, tags or priority. */
export default async function tool(input: Input) {
  const current = await request<Todo>("GET", `/todos/${encodeURIComponent(input.id)}`);
  const body: Record<string, unknown> = {
    title: input.title,
    whenDate: clear(input.date),
    deadline: clear(input.deadline),
    description: input.notes,
    tags: input.tags,
    priority: input.priority === "none" ? null : input.priority,
  };
  for (const key of Object.keys(body)) if (body[key] === undefined) delete body[key];
  if (current.recurrenceRule) {
    body.scope = "this";
    if (input.occurrenceDate) body.occurrenceDate = input.occurrenceDate;
  }
  const todo = await request<Todo>("PATCH", `/todos/${encodeURIComponent(input.id)}`, { body });
  return { id: todo.id, title: todo.title, date: todo.whenDate, deadline: todo.deadline, tags: todo.tags };
}
