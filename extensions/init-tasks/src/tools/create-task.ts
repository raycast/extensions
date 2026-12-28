import { Tool } from "@raycast/api";
import { request, Todo } from "../api";

type Input = {
  /** The task's title, short and clear. */
  title: string;
  /** Optional notes, in Markdown. */
  notes?: string;
  /** Optional day to do it, yyyy-MM-dd in the user's time zone. */
  date?: string;
  /** Optional deadline, yyyy-MM-dd. */
  deadline?: string;
  /** Optional project or area id, from the get-projects tool. */
  projectId?: string;
  /** Optional tag names. */
  tags?: string[];
  /** Optional priority. */
  priority?: "low" | "medium" | "high";
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Add this task to init.Tasks?",
  info: [
    { name: "Title", value: input.title },
    { name: "Date", value: input.date },
    { name: "Deadline", value: input.deadline },
    { name: "Tags", value: input.tags?.join(", ") },
    { name: "Priority", value: input.priority },
  ],
});

/** Adds a task to the user's init.Tasks. */
export default async function tool(input: Input) {
  const todo = await request<Todo>("POST", "/todos", {
    body: {
      title: input.title,
      ...(input.notes ? { description: input.notes } : {}),
      ...(input.date ? { whenDate: input.date } : {}),
      ...(input.deadline ? { deadline: input.deadline } : {}),
      ...(input.projectId ? { parentId: input.projectId } : {}),
      ...(input.tags?.length ? { tags: input.tags } : {}),
      ...(input.priority ? { priority: input.priority } : {}),
    },
  });
  return { id: todo.id, title: todo.title, date: todo.whenDate, deadline: todo.deadline };
}
