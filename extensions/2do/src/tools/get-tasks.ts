import { scopeArgs, Task, twoDo } from "../2do";
import { collectMatchingTasks, DISPLAY_LIMIT, hidesFutureStarts, scopeMatch } from "../scope-counts";
import { taskSummary } from "../task-summary";

type Input = {
  /**
   * Which tasks to get. One of:
   * "focus:all" (every open task, the default), "focus:today" (today's tasks that have started),
   * "focus:later-today", "focus:tomorrow", "focus:starred", "focus:scheduled",
   * "focus:deadlines" (every open task with a due date, overdue ones included),
   * "focus:deadlines-not-later" (the same, without tasks that start later), "focus:done" (completed tasks),
   * or a `scope` or `pausedScope` returned by get-lists-and-tags.
   */
  scope?: string;
  /**
   * The ID of a project or checklist, from an earlier get-tasks or create-task result, to get the items
   * inside it, completed ones included. Takes the place of `scope`.
   */
  parentTaskId?: string;
  /** Only return tasks whose title, notes, or tags contain this text, in any letter case. */
  search?: string;
};

const FOCUSES = [
  "all",
  "today",
  "later-today",
  "tomorrow",
  "starred",
  "scheduled",
  "deadlines",
  "deadlines-not-later",
  "done",
];

// An unknown scope would otherwise query every task and look like a real answer.
function checkScope(scope: string) {
  const [kind, id] = scope.split(":");
  if (kind === "focus" ? FOCUSES.includes(id) : ["list", "smart-list", "paused-tag"].includes(kind) && id) return;
  throw new Error(`Unknown scope "${scope}". Use a focus scope, or a scope returned by get-lists-and-tags.`);
}

// So a cut-off result keeps the most useful tasks: latest completions, or earliest deadlines.
function sortArgs(scope: string) {
  if (scope === "focus:done") return { sort: { field: "completed", direction: "descending" } };
  if (scope.startsWith("focus:deadlines")) return { sort: { field: "due_date", direction: "ascending" } };
}

// 2Do lets each list be excluded from All, Today, and Done, but doesn't report which ones are, so
// this can only warn. Tomorrow, Deadlines, and paused tags are All with a filter (see scopeArgs).
function excludedLists(scope: string) {
  if (["focus:starred", "focus:scheduled"].includes(scope) || /^(list|smart-list):/.test(scope)) return [];
  const view = scope === "focus:done" ? "Done" : ["focus:today", "focus:later-today"].includes(scope) ? "Today" : "All";
  return [`tasks in any list the user excluded from ${view} in 2Do (use that list's own scope to see them)`];
}

function matchesSearch(task: Task, search?: string) {
  const text = search?.trim().toLowerCase();
  return (
    !text || [task.title, task.notes, ...task.tags.map((t) => t.title)].some((s) => s?.toLowerCase().includes(text))
  );
}

/**
 * Get 2Do tasks in a scope, list, or smart list, or the items inside a project or checklist.
 */
export default async function (input: Input) {
  if (input.parentTaskId) {
    const { tasks } = await twoDo<{ tasks: Task[] }>("list_subtasks", {
      task_id: input.parentTaskId,
      paused_filter: "include",
    });
    const items = tasks.filter((t) => matchesSearch(t, input.search)).map(taskSummary);
    return { count: items.length, tasks: items, truncated: false };
  }

  const scope = input.scope || "focus:all";
  checkScope(scope);
  const inScope = scopeMatch(scope);
  // One more than is returned, to tell a full result from a cut-off one.
  const found = await collectMatchingTasks(
    { ...scopeArgs(scope), ...sortArgs(scope) },
    (t) => (!inScope || inScope(t)) && matchesSearch(t, input.search),
    DISPLAY_LIMIT + 1,
  );
  const paused = scope.startsWith("paused-tag:");
  const tasks = found.slice(0, DISPLAY_LIMIT).map(taskSummary);
  return {
    count: tasks.length,
    tasks,
    truncated: found.length > DISPLAY_LIMIT,
    notIncluded: [
      ...excludedLists(scope),
      "items inside projects and checklists",
      ...(paused ? [] : ["tasks with a paused tag"]),
      ...(hidesFutureStarts(scope) ? ["tasks that start later"] : []),
    ],
  };
}
