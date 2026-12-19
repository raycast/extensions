import { getOpenTodoClient } from "../api/instance";
import {
  getLocalToday,
  isTaskInToday,
  isTaskSomeday,
  isTaskUpcoming,
} from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { computeTaskAvailability, isTaskAvailable } from "../lib/urgency";
import { ALL_WORKSPACES_ID, WorkspacePartitioner } from "../lib/workspaces";
import { resolveToolWorkspace } from "./get-workspaces";

type Input = {
  /** Built-in view: today, inbox, upcoming, anytime, someday, sectors, completed, or all */
  view?:
    | "today"
    | "inbox"
    | "upcoming"
    | "anytime"
    | "someday"
    | "sectors"
    | "completed"
    | "all";
  /** Optional OpenTodo filter query (e.g. "p1 & !blocked", "energy: deep", "overdue") */
  filterQuery?: string;
  /** Optional workspace name or ID. Defaults to the user's active workspace. Use "all" to query all workspaces. */
  workspace?: string;
  /** Optional project name to filter by */
  project?: string;
};

export default async function getTasksTool(input: Input = {}) {
  const client = getOpenTodoClient();
  const workspaces = await client.listWorkspaces();
  const useAll = input.workspace?.toLowerCase() === "all";
  const resolvedWs = useAll
    ? undefined
    : await resolveToolWorkspace(workspaces, input.workspace);
  const targetWsId = useAll ? ALL_WORKSPACES_ID : resolvedWs?.id;
  if (!targetWsId) throw new Error("No workspace available.");
  const view = input.view ?? "today";
  const [projects, labels, sections, { tasks, warnings }] = await Promise.all([
    client.listProjects(),
    client.listLabels(),
    !input.filterQuery && view === "anytime" ? client.listSections() : [],
    input.filterQuery
      ? client.queryTasks(input.filterQuery, targetWsId)
      : client
          .listTasks({ workspace_id: resolvedWs?.id })
          .then((tasks) => ({ tasks, warnings: [] })),
  ]);
  let result = tasks;
  if (!input.filterQuery) {
    const today = getLocalToday();
    // Older servers ignore workspace_id. Keep filtering their raw rows.
    const partitioner = new WorkspacePartitioner(workspaces, projects, tasks);
    result = partitioner
      .filterTasks(tasks, targetWsId)
      .filter((t) => !t.deleted_at && !t.habit);
    if (view === "today") {
      result = result.filter((t) => isTaskInToday(t, today));
    } else if (view === "inbox") {
      result = result.filter(
        (t) =>
          !t.completed_at && !t.project_id && !isTaskSomeday(t) && !t.sector,
      );
    } else if (view === "upcoming") {
      result = result.filter((t) => isTaskUpcoming(t, today, 14));
    } else if (view === "anytime") {
      const availability = computeTaskAvailability(tasks, projects, sections);
      result = result.filter((t) => isTaskAvailable(t, availability, today));
    } else if (view === "someday") {
      result = result.filter((t) => !t.completed_at && isTaskSomeday(t));
    } else if (view === "sectors") {
      result = result.filter((t) => !t.completed_at && Boolean(t.sector));
    } else if (view === "completed") {
      result = result.filter((t) => Boolean(t.completed_at)).slice(0, 50);
    } else {
      result = result.filter((t) => !t.completed_at);
    }
  }

  if (input.project) {
    const pLower = input.project.toLowerCase();
    const matchingIds = new Set(
      projects
        .filter((p) => safeText(p.name).toLowerCase().includes(pLower))
        .map((p) => p.id),
    );
    result = result.filter(
      (t) => t.project_id && matchingIds.has(t.project_id),
    );
  }

  const projectById = new Map(projects.map((p) => [p.id, safeText(p.name)]));
  const labelById = new Map(labels.map((l) => [l.id, safeText(l.name)]));

  return {
    workspace: useAll
      ? "All Workspaces"
      : safeText(resolvedWs?.name, "Default"),
    count: result.length,
    ...(warnings.length ? { warnings: warnings.map((w) => safeText(w)) } : {}),
    tasks: result.slice(0, 60).map((t) => ({
      id: t.id,
      title: safeText(t.title),
      priority: t.priority ?? 4,
      due: t.due ?? null,
      deadline: t.deadline ?? null,
      start: t.start ?? null,
      sector: t.sector ?? null,
      energy: t.energy ?? null,
      estimate_minutes: t.estimate_minutes ?? null,
      project: t.project_id
        ? (projectById.get(t.project_id) ?? t.project_id)
        : "Inbox",
      labels: (t.labels ?? []).map((id) => labelById.get(id) ?? id),
      recurrence: t.recurrence ?? null,
      completed: Boolean(t.completed_at),
    })),
  };
}
