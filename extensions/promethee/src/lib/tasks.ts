import type { Task, TaskFilter, TaskQuery } from "../api/types";

export type { TaskFilter };

export const TASK_FILTERS: { title: string; value: TaskFilter }[] = [
  { title: "Open", value: "open" },
  { title: "Completed", value: "completed" },
  { title: "All", value: "all" },
  { title: "Today", value: "today" },
  { title: "High Priority", value: "high" },
];

export const NO_PROJECT = "No Project";

export function parseTaskFilter(value: string | undefined): TaskFilter {
  return TASK_FILTERS.some((filter) => filter.value === value) ? (value as TaskFilter) : "open";
}

export function taskQuery(filter: TaskFilter, options: { showCompleted: boolean; today: string }): TaskQuery {
  const status = filter === "completed" ? "completed" : filter === "all" || options.showCompleted ? "all" : "open";
  return {
    status,
    scheduled_date: filter === "today" ? options.today : undefined,
    priority_min: filter === "high" ? 3 : undefined,
    limit: 100,
  };
}

export function emptyTaskTitle(filter: TaskFilter): string {
  if (filter === "open") return "No open tasks";
  if (filter === "completed") return "No completed tasks";
  if (filter === "today") return "No tasks scheduled for today";
  if (filter === "high") return "No high priority tasks";
  return "No tasks";
}

export function groupTasksByProject(tasks: Task[]): { title: string; tasks: Task[] }[] {
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const title = task.projectName?.trim() || NO_PROJECT;
    const current = groups.get(title);
    if (current) current.push(task);
    else groups.set(title, [task]);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => {
      if (left === NO_PROJECT) return 1;
      if (right === NO_PROJECT) return -1;
      return left.localeCompare(right, "en-US");
    })
    .map(([title, grouped]) => ({ title, tasks: grouped }));
}
