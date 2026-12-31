import { Action, type Tool } from "@raycast/api";
import { target, taskChange, changeInfo } from "../lib/ai";
import { mergePages, type Page } from "../lib/model";
import { readNirvana, writeItemResult } from "../lib/nirvana";

type Input = {
  /** Exact task ID from search-tasks. Never guess. */
  id: string;
  /** Exact current title returned for that ID. */
  title: string;
  /** Modify just one property. Scheduling removes the manual star but preserves deadlines. */
  action:
    | "trash"
    | "complete"
    | "reopen"
    | "focus"
    | "unfocus"
    | "schedule"
    | "deadline"
    | "remind"
    | "rename"
    | "next"
    | "later"
    | "someday";
  /** For schedule or deadline use YYYY-MM-DD. For remind use a future ISO date-time with offset. For rename use the new title. Otherwise omit. */
  value?: string;
};

async function resolve(input: Input) {
  const changes = taskChange(input.action, input.value);
  const reopen = input.action === "reopen";
  const term = input.title.match(/[\p{L}\p{N}]+/u)?.[0];
  const query = ["is:task", reopen ? "is:completed" : "is:open", term ? `name:"${term}"` : ""]
    .join(" ")
    .trim();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const page: Page = await readNirvana<Page>("get_tasks", {
      query,
      limit: 200,
      ...(cursor ? { cursor } : {}),
    });
    if (!page.ok || !Array.isArray(page.groups)) throw new Error("Could not verify this task.");
    const rows = mergePages([page]);
    if (rows.some((row) => row.id === input.id)) {
      return { task: target(rows, input.id, input.title, reopen), changes };
    }
    if (!page.has_more || !page.next_cursor || cursors.has(page.next_cursor)) break;
    cursor = page.next_cursor;
    cursors.add(cursor);
  } while (cursor);
  throw new Error("Task is no longer available. Search again before updating.");
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { task, changes } = await resolve(input);
  return {
    style: input.action === "trash" ? Action.Style.Destructive : Action.Style.Regular,
    message:
      input.action === "trash"
        ? `Move “${task.name}” to Nirvana Trash?`
        : `Update “${task.name}” in Nirvana?`,
    info: [
      { name: "Current task", value: task.name },
      { name: "Area", value: task.areas.join(", ") || "Unassigned" },
      { name: "Project", value: task.project?.name || undefined },
      { name: "Task ID", value: task.id },
      ...changeInfo(changes),
    ],
  };
};

export default async function updateTask(input: Input) {
  const { task, changes } = await resolve(input);
  const result = await writeItemResult(changes, task.id);
  return { updated: true, ...result, action: input.action };
}
