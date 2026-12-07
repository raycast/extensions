import type { Project, Task } from "./client";
import { localDate, localDue } from "./dates";

export type Filter = "all" | "due" | "upcoming" | "inbox" | `project:${string}`;
export function taskRows(
  tasks: Task[],
  projects: Project[],
  filter: Filter,
  today = localDate(),
) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const rows = tasks.flatMap((task) => {
    const project = task.project_id ? byId.get(task.project_id) : undefined;
    if (
      task.completed_at != null ||
      task.deleted_at != null ||
      task.skipped ||
      project?.archived ||
      project?.deleted_at != null
    )
      return [];
    if (filter === "inbox" && task.project_id) return [];
    if (filter.startsWith("project:") && task.project_id !== filter.slice(8))
      return [];
    const due = localDue(task.due);
    if (filter === "upcoming" && (!due || due.date <= today)) return [];
    if (
      filter === "due" &&
      (!due ||
        due.date > today ||
        (task.start && (task.start === "someday" || task.start > today)))
    )
      return [];
    const title = task.title?.startsWith("enc:")
      ? "Encrypted task"
      : displayText(task.title ?? "") || "Untitled task";
    const projectName = project?.name.startsWith("enc:")
      ? "Encrypted project"
      : (project?.name ?? (task.project_id ? "Project" : "Inbox"));
    return [
      {
        task,
        title,
        projectName,
        projectColor: project?.color || undefined,
        writableProject: project?.role !== "viewer",
        due,
        priority: task.priority ?? 4,
      },
    ];
  });
  return rows.sort(
    (a, b) =>
      (a.due?.date ?? "9999-12-31").localeCompare(
        b.due?.date ?? "9999-12-31",
      ) ||
      (a.due?.time ?? "").localeCompare(b.due?.time ?? "") ||
      a.priority - b.priority ||
      a.title.localeCompare(b.title) ||
      a.task.id.localeCompare(b.task.id),
  );
}

export function dueLabel(
  due: ReturnType<typeof localDue>,
  today = localDate(),
) {
  if (!due) return "";
  return [due.date === today ? "Today" : due.date, due.time]
    .filter(Boolean)
    .join(" ");
}

export type TaskRow = ReturnType<typeof taskRows>[number];

// Keep the link label on a single line, including links containing balanced parentheses.
export function displayText(text: string) {
  return text
    .replace(/!?\[((?:[^[\]]|\[[^\]]*\])*)\]\((?:[^()\s]|\([^()]*\))*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function groupTasks(rows: TaskRow[], today = localDate()) {
  const next = new Date(today + "T12:00:00");
  next.setDate(next.getDate() + 1);
  const tomorrow = localDate(next);
  const groups = new Map<string, TaskRow[]>();
  for (const row of rows) {
    const day = row.due?.date;
    const label = !day
      ? "No Due Date"
      : day < today
        ? "Overdue"
        : day === today
          ? "Today"
          : day === tomorrow
            ? "Tomorrow"
            : "Upcoming";
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(row);
  }
  return groups;
}

export function compactDate(date: string, today = localDate()) {
  const value = new Date(date + "T12:00:00");
  if (Number.isNaN(value.getTime())) return date;
  return value.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.slice(0, 4) !== today.slice(0, 4)
      ? ({ year: "numeric" } as const)
      : {}),
  });
}

export function dateAccessory(
  row: TaskRow,
  dayAlreadyShown: boolean,
  today = localDate(),
) {
  if (!row.due) return "";
  const day =
    row.due.date === today ? "Today" : compactDate(row.due.date, today);
  return [dayAlreadyShown ? "" : day, row.due.time].filter(Boolean).join(" · ");
}

export function matchesSearch(row: TaskRow, query = "") {
  const searchable = (row.title + " " + row.projectName).toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .trim()
    .split(/\s+/)
    .every((word) => searchable.includes(word));
}
