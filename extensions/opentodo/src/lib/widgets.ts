import type { Project, Task, TimeEntry, Workspace } from "../api/types";
import { taskPlans, type DayPlans } from "./work-blocks";
import {
  addDaysYmd,
  isTaskDeferred,
  isTaskInToday,
  isTaskOverdue,
  isTaskSomeday,
} from "./dates";
import {
  ALL_WORKSPACES_ID,
  isWorkspaceFeatureEnabled,
  WorkspacePartitioner,
} from "./workspaces";

function uniqueId(items: { id: string; name: string }[], query: string) {
  const exact = items.find((item) => item.id === query);
  if (exact) return exact.id;
  const matches = items.filter(
    (item) => item.name.toLowerCase() === query.toLowerCase(),
  );
  return matches.length === 1 ? matches[0].id : undefined;
}

export function widgetScope(
  partitioner: WorkspacePartitioner,
  projects: Project[],
  activeId: string,
  preferences: { workspace?: string; project?: string },
) {
  const name = preferences.workspace?.trim();
  const workspaceId =
    name === "*"
      ? ALL_WORKSPACES_ID
      : name
        ? uniqueId(partitioner.workspaces, name)
        : activeId;
  if (!workspaceId) return { error: "Check workspace name or ID" } as const;
  const project = preferences.project?.trim();
  if (!project) return { workspaceId };
  const candidates = partitioner
    .filterProjects(projects, workspaceId)
    .filter((p) => !p.deleted_at && !p.archived);
  const projectId = uniqueId(candidates, project);
  if (!projectId) return { error: "Check project name or ID" } as const;
  return {
    workspaceId: partitioner.getProjectWorkspaceId(projectId),
    projectId,
  };
}

export type TaskPeriod = "today" | "tomorrow" | "upcoming" | "all";

export const taskPeriodLabels: Record<TaskPeriod, string> = {
  today: "Today and Overdue",
  tomorrow: "Tomorrow",
  upcoming: "Next 7 Days",
  all: "All Open Tasks",
};

export function widgetPlans(
  tasks: Task[],
  workspaces: Workspace[],
  period: TaskPeriod,
  today: string,
): DayPlans {
  if (period === "all") return new Map();
  if (period === "today") return taskPlans(tasks, workspaces, today);
  const tomorrow = addDaysYmd(today, 1);
  return taskPlans(
    tasks,
    workspaces,
    tomorrow,
    period === "tomorrow" ? tomorrow : addDaysYmd(today, 7),
  );
}

export function widgetTasks(
  tasks: Task[],
  period: TaskPeriod,
  today: string,
  {
    projectId,
    limit = 12,
    plans,
  }: { projectId?: string; limit?: number; plans?: DayPlans } = {},
) {
  const tomorrow = addDaysYmd(today, 1);
  const weekEnd = addDaysYmd(today, 7);
  const date = (task: Task) => plans?.get(task.id)?.first ?? task.due;
  return tasks
    .filter((t) => {
      if (
        t.habit ||
        t.deleted_at ||
        t.completed_at ||
        (projectId && t.project_id !== projectId)
      )
        return false;
      switch (period) {
        case "today":
          return isTaskInToday(t, today, undefined, plans?.has(t.id));
        case "tomorrow":
          return (
            !isTaskSomeday(t) &&
            !isTaskDeferred(t, tomorrow) &&
            (plans?.has(t.id) ||
              t.due?.date === tomorrow ||
              t.deadline === tomorrow ||
              t.start === tomorrow)
          );
        case "upcoming":
          return (
            !isTaskSomeday(t) &&
            !isTaskDeferred(t, weekEnd) &&
            (plans?.has(t.id) ||
              [t.start, t.due?.date, t.deadline].some(
                (day) => day && day > today && day <= weekEnd,
              ))
          );
        case "all":
          return true;
      }
    })
    .sort(
      (a, b) =>
        Number(isTaskOverdue(b, today)) - Number(isTaskOverdue(a, today)) ||
        (date(a)?.date ?? a.deadline ?? "9999").localeCompare(
          date(b)?.date ?? b.deadline ?? "9999",
        ) ||
        (a.priority ?? 4) - (b.priority ?? 4) ||
        (date(a)?.time ?? "24:00").localeCompare(date(b)?.time ?? "24:00"),
    )
    .slice(0, limit);
}

export function widgetFocus(
  partitioner: WorkspacePartitioner,
  tasks: Task[],
  running: TimeEntry,
  scope: { workspaceId: string; projectId?: string },
) {
  const task = tasks.find(
    (t) =>
      t.id === running.taskId &&
      (!scope.projectId || t.project_id === scope.projectId) &&
      !t.deleted_at &&
      !t.completed_at &&
      !t.habit,
  );
  if (!task) return;
  const id = partitioner.getTaskWorkspaceId(task);
  if (scope.workspaceId !== ALL_WORKSPACES_ID && scope.workspaceId !== id)
    return;
  const workspace = partitioner.getWorkspaceById(id);
  if (
    !workspace ||
    !isWorkspaceFeatureEnabled(workspace, "time-tracking") ||
    (running.focus && !isWorkspaceFeatureEnabled(workspace, "focus"))
  )
    return;
  return task;
}
