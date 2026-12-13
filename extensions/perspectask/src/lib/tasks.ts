import type { CreateTaskData, Task, UpdateTaskData } from "@perspectask/sdk";

export type TaskStatus = NonNullable<Task["status"]>;
export type TaskPriority = 0 | 1 | 2 | 3;

export const STATUSES: TaskStatus[] = [
  "ACTIVE",
  "READY",
  "IN_PROGRESS",
  "WAITING",
  "DELEGATED",
  "COMPLETED",
  "CANCELLED",
];

export const STATUS_LABELS: Record<TaskStatus, string> = {
  ACTIVE: "Active",
  READY: "Ready",
  IN_PROGRESS: "In Progress",
  WAITING: "Waiting",
  DELEGATED: "Delegated",
  COMPLETED: "Completed",
  CANCELLED: "Canceled",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  0: "No Priority",
  1: "High",
  2: "Medium",
  3: "Low",
};

/** An open task comes back without `status`, which means ACTIVE. */
export function statusOf(task: Pick<Task, "status">): TaskStatus {
  return task.status ?? "ACTIVE";
}

export function isDone(task: Pick<Task, "status">): boolean {
  const status = statusOf(task);
  return status === "COMPLETED" || status === "CANCELLED";
}

export type Perspective = "day" | "week" | "month" | "quarter" | "year" | "lifetime" | "none";

export const PERSPECTIVES: { value: Perspective; title: string }[] = [
  { value: "day", title: "Day" },
  { value: "week", title: "Week" },
  { value: "month", title: "Month" },
  { value: "quarter", title: "Quarter" },
  { value: "year", title: "Year" },
  { value: "lifetime", title: "Lifetime" },
  { value: "none", title: "No Deadline" },
];

const PERSPECTIVE_BY_PREFIX: Record<string, Perspective> = {
  d: "day",
  w: "week",
  m: "month",
  q: "quarter",
  y: "year",
  l: "lifetime",
};

export function perspectiveOf(task: Pick<Task, "deadline">): Perspective {
  if (!task.deadline) return "none";
  return PERSPECTIVE_BY_PREFIX[task.deadline.split("-")[0]] ?? "none";
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Turns a column id (d-8-12-2026, w-50-2026, m-12-2026, q-4-2026, y-2026, l) into words. */
export function deadlineLabel(deadline: string | undefined): string {
  if (!deadline) return "No deadline";
  const [prefix, ...parts] = deadline.split("-");
  const numbers = parts.map(Number);
  switch (prefix) {
    case "d": {
      const [day, month, year] = numbers;
      return `${MONTHS[month - 1]?.slice(0, 3) ?? month} ${day}, ${year}`;
    }
    case "w":
      return `Week ${numbers[0]}, ${numbers[1]}`;
    case "m":
      return `${MONTHS[numbers[0] - 1] ?? numbers[0]} ${numbers[1]}`;
    case "q":
      return `Q${numbers[0]} ${numbers[1]}`;
    case "y":
      return String(numbers[0]);
    case "l":
      return "Lifetime";
    default:
      return deadline;
  }
}

export function isOverdue(task: Pick<Task, "deadline_date" | "status">, now: Date = new Date()): boolean {
  return Boolean(task.deadline_date) && !isDone(task) && new Date(task.deadline_date as string) < now;
}

export type TaskFilter =
  "all" | "scheduled" | "open" | "overdue" | "IN_PROGRESS" | "READY" | "WAITING" | "DELEGATED" | "done";

export const TASK_FILTERS: { value: TaskFilter; title: string }[] = [
  { value: "open", title: "Open Tasks" },
  { value: "all", title: "All Tasks" },
  { value: "scheduled", title: "Scheduled" },
  { value: "overdue", title: "Overdue" },
  { value: "IN_PROGRESS", title: "In Progress" },
  { value: "READY", title: "Ready" },
  { value: "WAITING", title: "Waiting" },
  { value: "DELEGATED", title: "Delegated" },
  { value: "done", title: "Done" },
];

export function filterTasks<T extends Pick<Task, "status" | "deadline" | "deadline_date" | "encrypted">>(
  tasks: T[],
  filter: TaskFilter,
  now: Date = new Date(),
): T[] {
  const visible = tasks.filter((task) => !task.encrypted);
  switch (filter) {
    case "all":
      return visible;
    case "scheduled":
      return visible.filter((task) => !isDone(task) && Boolean(task.deadline));
    case "open":
      return visible.filter((task) => !isDone(task));
    case "overdue":
      return visible.filter((task) => isOverdue(task, now));
    case "done":
      return visible.filter(isDone);
    default:
      return visible.filter((task) => statusOf(task) === filter);
  }
}

const PRIORITY_RANK = (priority: Task["priority"]) => (priority ? priority : 4);

/** Soonest deadline first, then highest priority, then title. */
export function compareTasks(a: Task, b: Task): number {
  const aDate = a.deadline_date ? Date.parse(a.deadline_date) : Number.POSITIVE_INFINITY;
  const bDate = b.deadline_date ? Date.parse(b.deadline_date) : Number.POSITIVE_INFINITY;
  if (aDate !== bDate) return aDate - bDate;
  const byPriority = PRIORITY_RANK(a.priority) - PRIORITY_RANK(b.priority);
  if (byPriority !== 0) return byPriority;
  return (a.title ?? "").localeCompare(b.title ?? "");
}

export function groupByPerspective(tasks: Task[]): { perspective: Perspective; title: string; tasks: Task[] }[] {
  return PERSPECTIVES.map(({ value, title }) => ({
    perspective: value,
    title,
    tasks: tasks.filter((task) => perspectiveOf(task) === value).sort(compareTasks),
  })).filter((group) => group.tasks.length > 0);
}

export const DEADLINE_OPTIONS: { value: string; title: string }[] = [
  { value: "", title: "No Deadline" },
  { value: "today", title: "Today" },
  { value: "tomorrow", title: "Tomorrow" },
  { value: "this-week", title: "This Week" },
  { value: "next-week", title: "Next Week" },
  { value: "this-month", title: "This Month" },
  { value: "next-month", title: "Next Month" },
  { value: "this-quarter", title: "This Quarter" },
  { value: "next-quarter", title: "Next Quarter" },
  { value: "this-year", title: "This Year" },
  { value: "next-year", title: "Next Year" },
  { value: "lifetime", title: "Lifetime" },
];

export interface TaskFormValues {
  title: string;
  description: string;
  deadline: string;
  deadlineDate?: Date | null;
  priority: string;
  parentId: string;
}

export function validateTaskForm(values: Pick<TaskFormValues, "title">): Partial<Record<keyof TaskFormValues, string>> {
  return values.title.trim() ? {} : { title: "Give the task a title" };
}

/** An empty description is left out: the API refuses "". */
export function buildCreateTaskRequest(values: TaskFormValues): CreateTaskData["body"] {
  const body: CreateTaskData["body"] = { title: values.title.trim() };
  const description = values.description.trim();
  if (description) body.description = description;
  if (values.deadline) body.deadline = values.deadline;
  const priority = Number(values.priority) as TaskPriority;
  if (priority) body.priority = priority;
  if (values.parentId) body.parent_id = values.parentId;
  return body;
}

/** Only what changed, so an untouched field is never rewritten. */
export function buildEditTaskRequest(
  task: Pick<Task, "title" | "description">,
  values: Pick<TaskFormValues, "title" | "description">,
): UpdateTaskData["body"] | undefined {
  const body: UpdateTaskData["body"] = {};
  const title = values.title.trim();
  const description = values.description.trim();
  if (title && title !== (task.title ?? "")) body.title = title;
  if (description && description !== (task.description ?? "")) body.description = description;
  return Object.keys(body).length > 0 ? body : undefined;
}

export function taskTitle(task: Pick<Task, "title" | "encrypted">): string {
  if (task.encrypted) return "Encrypted task";
  return task.title?.trim() || "Untitled task";
}

export function childIds(task: Pick<Task, "children">): string[] {
  return (task.children ?? []).map((child) => (typeof child === "string" ? child : (child.id ?? ""))).filter(Boolean);
}

/** Ids are short unique prefixes that can differ in length between responses, so match by prefix too. */
export function findTask<T>(tasksById: Map<string, T>, id: string | undefined): T | undefined {
  if (!id) return undefined;
  const exact = tasksById.get(id);
  if (exact) return exact;
  for (const [key, task] of tasksById) {
    if (key.startsWith(id) || id.startsWith(key)) return task;
  }
  return undefined;
}

/**
 * The open tasks of the newest timers, one entry per task, newest first. `timers` must be newest first,
 * as the API returns them. Encrypted, done and `excludeId` tasks are skipped.
 */
export function recentTimerTasks(
  timers: { task_id: string }[],
  tasksById: Map<string, Task>,
  { max, excludeId }: { max: number; excludeId?: string },
): Task[] {
  const excluded = findTask(tasksById, excludeId);
  const seen = new Set<Task>();
  const result: Task[] = [];
  for (const timer of timers) {
    if (result.length >= max) break;
    const task = findTask(tasksById, timer.task_id);
    if (!task || seen.has(task) || task === excluded || task.encrypted || isDone(task)) continue;
    seen.add(task);
    result.push(task);
  }
  return result;
}

/** The task's total like the web app shows it: its finished timers plus the one running now. */
export function taskTotalSeconds(task: Pick<Task, "worked_time"> | undefined, runningSeconds: number): number {
  return (task?.worked_time ?? 0) + runningSeconds;
}
