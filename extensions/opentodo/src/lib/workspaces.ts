import type {
  CustomFieldDef,
  HabitSummary,
  Label,
  Note,
  Project,
  RoutineRule,
  SavedView,
  Task,
  Workspace,
  WorkspaceFeatureKey,
} from "../api/types";

export const ALL_WORKSPACES_ID = "__all__";

export const WORKSPACE_FEATURE_LABELS: Record<
  WorkspaceFeatureKey,
  { title: string; description: string }
> = {
  notes: {
    title: "Notes",
    description: "Standalone notes, daily notes, templates, and wiki-links",
  },
  calendar: {
    title: "Calendar",
    description: "Calendar views, time blocking, frames, and slots",
  },
  habits: {
    title: "Habits",
    description: "Habit tracker, streaks, strength, targets, and amounts",
  },
  "time-tracking": {
    title: "Time Tracking",
    description: "Timers, time entries, and tracked vs. estimated totals",
  },
  focus: {
    title: "Focus Mode",
    description: "Pomodoro, Flowtime, and Countdown focus sessions",
  },
  routines: {
    title: "Routines",
    description: "Multi-step automation rules and AI proposals",
  },
  reviews: {
    title: "Reviews & Objectives",
    description: "Close the day, weekly review, stats, and objectives",
  },
  locations: {
    title: "Locations",
    description: "Task locations, saved places, and location reminders",
  },
};

export function sortWorkspaces(workspaces: readonly Workspace[]): Workspace[] {
  return [...workspaces].sort(
    (a, b) =>
      Number(Boolean(b.default)) - Number(Boolean(a.default)) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}

export function resolveDefaultWorkspace(
  workspaces: Workspace[],
): Workspace | undefined {
  return workspaces.find((w) => w.default) ?? workspaces[0];
}

export function findWorkspaceByNameOrId(
  workspaces: Workspace[],
  query: string | undefined,
): Workspace | undefined {
  if (!query?.trim()) return undefined;
  const normalized = query.trim().toLowerCase();
  return workspaces.find(
    (w) => w.id === query.trim() || w.name.toLowerCase() === normalized,
  );
}

/**
 * Checks OpenTodo's per-workspace feature flag.
 * Per OpenTodo docs: missing key or `{}` means enabled; explicit `false` means disabled.
 */
export function isWorkspaceFeatureEnabled(
  workspace: Workspace | undefined,
  feature: WorkspaceFeatureKey,
): boolean {
  if (!workspace) return true;
  return workspace.features?.[feature] !== false;
}

/**
 * Returns the workspace_id value to send on POST/PATCH when writing into a workspace.
 * For non-default workspaces, always send `workspace.id`.
 * For default workspaces with standard `ot_` tokens, omit or null unless using a workspace-scoped token.
 */
export function getWriteWorkspaceId(
  workspace: Workspace | undefined,
  options?: { isScopedToken?: boolean; explicitForRule?: boolean },
): string | undefined {
  if (!workspace) return undefined;
  if (options?.explicitForRule) return workspace.id;
  if (workspace.default && !options?.isScopedToken) return undefined;
  return workspace.id;
}

/**
 * Use the server's effective workspace for tasks. Resolve other collections,
 * older servers and optimistic rows with the same inheritance rules:
 *   1. `own(wsId)`: null, empty, or unknown foreign workspace ID -> default workspace ID.
 *   2. Project: follows its root ancestor project's `workspace_id`.
 *   3. Task: follows `project_id` -> `parent_id` chain -> `own(task.workspace_id)`.
 *   4. Note: follows `project_id` -> `own(note.workspace_id)`.
 *   5. Label / SavedView: `own(entity.workspace_id)`.
 *   6. RoutineRule: follows `project_id`, or `workspace_id` (`null` means "Every workspace").
 *   7. CustomFieldDef: `project_id` (inherited by sub-projects), `workspace_id` (all projects in ws), or `"*"` (global).
 */
export class WorkspacePartitioner {
  readonly workspaces: Workspace[];
  readonly defaultWorkspaceId: string;
  private readonly knownWorkspaceIds: Set<string>;
  private readonly projectById: Map<string, Project>;
  private readonly taskById: Map<string, Task>;
  private readonly projectWorkspaceCache = new Map<string, string>();
  private readonly taskWorkspaceCache = new Map<string, string>();

  constructor(workspaces: Workspace[], projects: Project[], tasks: Task[]) {
    this.workspaces = workspaces;
    this.defaultWorkspaceId = resolveDefaultWorkspace(workspaces)?.id ?? "";
    this.knownWorkspaceIds = new Set(workspaces.map((w) => w.id));
    this.projectById = new Map(projects.map((p) => [p.id, p]));
    this.taskById = new Map(tasks.map((t) => [t.id, t]));
  }

  own(workspaceId: string | null | undefined): string {
    if (workspaceId && this.knownWorkspaceIds.has(workspaceId)) {
      return workspaceId;
    }
    return this.defaultWorkspaceId;
  }

  getWorkspaceById(id: string): Workspace | undefined {
    return this.workspaces.find((w) => w.id === id);
  }

  getProjectWorkspaceId(
    projectOrId: Project | string | null | undefined,
  ): string {
    if (!projectOrId) return this.defaultWorkspaceId;
    const project =
      typeof projectOrId === "string"
        ? this.projectById.get(projectOrId)
        : projectOrId;
    if (!project) return this.defaultWorkspaceId;

    const cached = this.projectWorkspaceCache.get(project.id);
    if (cached !== undefined) return cached;

    let current: Project | undefined = project;
    const visited = new Set<string>();
    while (current?.parent_id && !visited.has(current.id)) {
      visited.add(current.id);
      const parent = this.projectById.get(current.parent_id);
      if (!parent) break;
      current = parent;
    }

    const wsId = this.own(current?.workspace_id);
    this.projectWorkspaceCache.set(project.id, wsId);
    return wsId;
  }

  getTaskWorkspaceId(taskOrId: Task | string): string {
    const task =
      typeof taskOrId === "string" ? this.taskById.get(taskOrId) : taskOrId;
    if (!task) return this.defaultWorkspaceId;

    const effective =
      task.task_state?.workspace_id ??
      this.taskById.get(task.id)?.task_state?.workspace_id;
    if (effective) return effective;

    const cached = this.taskWorkspaceCache.get(task.id);
    if (cached !== undefined) return cached;

    if (task.project_id && this.projectById.has(task.project_id)) {
      const wsId = this.getProjectWorkspaceId(task.project_id);
      this.taskWorkspaceCache.set(task.id, wsId);
      return wsId;
    }

    // Follow parent task chain if subtask has no explicit project_id
    let current: Task | undefined = task;
    const visited = new Set<string>();
    while (current?.parent_id && !visited.has(current.id)) {
      visited.add(current.id);
      const parent = this.taskById.get(current.parent_id);
      if (!parent) break;
      if (parent.project_id && this.projectById.has(parent.project_id)) {
        const wsId = this.getProjectWorkspaceId(parent.project_id);
        this.taskWorkspaceCache.set(task.id, wsId);
        return wsId;
      }
      current = parent;
    }

    const wsId = this.own(current?.workspace_id ?? task.workspace_id);
    this.taskWorkspaceCache.set(task.id, wsId);
    return wsId;
  }

  getNoteWorkspaceId(note: Note): string {
    if (note.project_id && this.projectById.has(note.project_id)) {
      return this.getProjectWorkspaceId(note.project_id);
    }
    return this.own(note.workspace_id);
  }

  getLabelWorkspaceId(label: Label): string {
    return this.own(label.workspace_id);
  }

  getViewWorkspaceId(view: SavedView): string {
    return this.own(view.workspace_id);
  }

  getHabitWorkspaceId(habit: HabitSummary): string {
    const backingTask = this.taskById.get(habit.id);
    if (backingTask) {
      return this.getTaskWorkspaceId(backingTask);
    }
    if (habit.project_id && this.projectById.has(habit.project_id)) {
      return this.getProjectWorkspaceId(habit.project_id);
    }
    return this.defaultWorkspaceId;
  }

  isRuleInWorkspace(rule: RoutineRule, workspaceId: string): boolean {
    if (workspaceId === ALL_WORKSPACES_ID) return true;
    if (rule.project_id && this.projectById.has(rule.project_id)) {
      return this.getProjectWorkspaceId(rule.project_id) === workspaceId;
    }
    // For personal rules, null/undefined workspace_id means "Every workspace"
    if (!rule.workspace_id) return true;
    return this.own(rule.workspace_id) === workspaceId;
  }

  getCustomFieldsForTask(
    task: Task,
    allFields: CustomFieldDef[],
  ): CustomFieldDef[] {
    const liveFields = allFields.filter((f) => !f.deleted_at);
    const taskWsId = this.getTaskWorkspaceId(task);

    // Collect project ancestor chain for inherited project fields
    const ancestorProjectIds = new Set<string>();
    let currentProjId = task.project_id;
    const visited = new Set<string>();
    while (currentProjId && !visited.has(currentProjId)) {
      visited.add(currentProjId);
      ancestorProjectIds.add(currentProjId);
      currentProjId = this.projectById.get(currentProjId)?.parent_id ?? null;
    }

    return liveFields
      .filter((field) => {
        if (field.workspace_id === "*") return true;
        if (field.project_id) return ancestorProjectIds.has(field.project_id);
        if (field.workspace_id)
          return this.own(field.workspace_id) === taskWsId;
        return false;
      })
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  }

  filterProjects(projects: Project[], workspaceId: string): Project[] {
    if (workspaceId === ALL_WORKSPACES_ID) return projects;
    return projects.filter(
      (p) => this.getProjectWorkspaceId(p) === workspaceId,
    );
  }

  filterTasks(tasks: Task[], workspaceId: string): Task[] {
    if (workspaceId === ALL_WORKSPACES_ID) return tasks;
    return tasks.filter((t) => this.getTaskWorkspaceId(t) === workspaceId);
  }

  filterNotes(notes: Note[], workspaceId: string): Note[] {
    if (workspaceId === ALL_WORKSPACES_ID) return notes;
    return notes.filter((n) => this.getNoteWorkspaceId(n) === workspaceId);
  }

  filterLabels(labels: Label[], workspaceId: string): Label[] {
    if (workspaceId === ALL_WORKSPACES_ID) return labels;
    return labels.filter((l) => this.getLabelWorkspaceId(l) === workspaceId);
  }

  filterViews(views: SavedView[], workspaceId: string): SavedView[] {
    if (workspaceId === ALL_WORKSPACES_ID) return views;
    return views.filter((v) => this.getViewWorkspaceId(v) === workspaceId);
  }

  filterHabits(habits: HabitSummary[], workspaceId: string): HabitSummary[] {
    return habits.filter((h) => {
      const owner = this.getHabitWorkspaceId(h);
      return (
        (workspaceId === ALL_WORKSPACES_ID || owner === workspaceId) &&
        isWorkspaceFeatureEnabled(this.getWorkspaceById(owner), "habits")
      );
    });
  }

  filterRules(rules: RoutineRule[], workspaceId: string): RoutineRule[] {
    if (workspaceId === ALL_WORKSPACES_ID) return rules;
    return rules.filter((r) => this.isRuleInWorkspace(r, workspaceId));
  }
}

export interface WorkspaceStats {
  openTasks: number;
  projects: number;
  notes: number;
  habits: number;
  labels: number;
  enabledFeatureCount: number;
}

export function computeWorkspaceStats(
  workspace: Workspace,
  partitioner: WorkspacePartitioner,
  data: {
    tasks: Task[];
    projects: Project[];
    notes: Note[];
    labels: Label[];
  },
): WorkspaceStats {
  const wsTasks = partitioner
    .filterTasks(data.tasks, workspace.id)
    .filter((t) => !t.deleted_at);
  const openTasks = wsTasks.filter((t) => !t.completed_at && !t.habit).length;
  const habits = wsTasks.filter(
    (t) => !t.completed_at && Boolean(t.habit) && !t.habit_graduated_at,
  ).length;
  const projects = partitioner
    .filterProjects(data.projects, workspace.id)
    .filter((p) => !p.deleted_at && !p.archived).length;
  const notes = partitioner
    .filterNotes(data.notes, workspace.id)
    .filter((n) => !n.deleted_at).length;
  const labels = partitioner
    .filterLabels(data.labels, workspace.id)
    .filter((l) => !l.deleted_at).length;
  const enabledFeatureCount = (
    Object.keys(WORKSPACE_FEATURE_LABELS) as WorkspaceFeatureKey[]
  ).filter((key) => isWorkspaceFeatureEnabled(workspace, key)).length;

  return { openTasks, projects, notes, habits, labels, enabledFeatureCount };
}
