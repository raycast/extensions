import type {
  CustomFieldDef,
  HabitSummary,
  Label,
  Note,
  Project,
  RoutineRule,
  SavedView,
  Task,
  TaskPatchInput,
  Workspace,
  WorkspaceFeatureKey,
} from "../api/types";
import { safeText } from "./e2ee";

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

function workspaceMatches(workspaces: Workspace[], query?: string) {
  const key = query?.trim();
  if (!key) return [];
  const exact = workspaces.find((w) => w.id === key);
  if (exact) return [exact];
  const name = key.toLowerCase();
  return workspaces.filter((w) => w.name.trim().toLowerCase() === name);
}

export function findWorkspaceByNameOrId(
  workspaces: Workspace[],
  query: string | undefined,
): Workspace | undefined {
  const matches = workspaceMatches(workspaces, query);
  if (matches.length > 1) {
    throw new Error(
      `Workspace "${safeText(query)}" is ambiguous. Use its workspace ID.`,
    );
  }
  return matches[0];
}

export interface WorkspaceSelection {
  id?: string;
  preferred?: string;
}

// Quick commands and AI tools can accept an explicit name or ID. A typo
// must never turn a write into a request for the default workspace.
export function resolveCommandWorkspace(
  workspaces: Workspace[],
  selection: WorkspaceSelection,
  requested?: string,
): Workspace {
  if (
    !requested?.trim() &&
    selection.id &&
    selection.id !== ALL_WORKSPACES_ID
  ) {
    // A stored ID must never become a name match after access is revoked.
    const stored = workspaces.find((w) => w.id === selection.id);
    if (!stored)
      throw new Error(
        "Selected workspace unavailable. Switch workspaces and try again.",
      );
    return stored;
  }
  const query = requested?.trim() || selection.preferred?.trim();
  if (query) {
    const matched = findWorkspaceByNameOrId(workspaces, query);
    if (matched) return matched;
    const available = workspaces.map((w) => safeText(w.name)).join(", ");
    throw new Error(
      `Workspace "${safeText(query)}" not found.${available ? ` Available workspaces: ${available}.` : ""}`,
    );
  }
  const activeWorkspace = resolveDefaultWorkspace(workspaces);
  if (!activeWorkspace) throw new Error("No workspace available.");
  return activeWorkspace;
}

// Resolve a stored selection against the workspaces this token can actually see.
// "All" still has a single active workspace for creating new items.
export function resolveWorkspaceSelection(
  workspaces: Workspace[],
  selection: WorkspaceSelection,
) {
  const defaultWorkspace = resolveDefaultWorkspace(workspaces);
  const isAllWorkspaces = selection.id === ALL_WORKSPACES_ID;
  const preferred = workspaceMatches(workspaces, selection.preferred);
  const stored = workspaces.find((ws) => ws.id === selection.id);
  const activeWorkspace = isAllWorkspaces
    ? defaultWorkspace
    : (stored ?? (preferred.length === 1 ? preferred[0] : defaultWorkspace));
  return {
    activeWorkspace,
    defaultWorkspace,
    ambiguousPreference: !isAllWorkspaces && !stored && preferred.length > 1,
    isAllWorkspaces,
    selectedId: isAllWorkspaces
      ? ALL_WORKSPACES_ID
      : (activeWorkspace?.id ?? ""),
  };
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

// A saved list can refresh before its task-state snapshot. Never turn an
// unknown owner or an unrelated edit into a move to the default Inbox.
export function taskPlacementPatch(
  task: Task,
  {
    originalWorkspaceId,
    workspace,
    projectId,
    sectionId,
    isScopedToken,
  }: {
    originalWorkspaceId: string;
    workspace?: Workspace;
    projectId: string;
    sectionId: string;
    isScopedToken: boolean;
  },
): TaskPatchInput {
  if (!originalWorkspaceId || !workspace) return {};
  const moved =
    workspace.id !== originalWorkspaceId ||
    projectId !== (task.project_id ?? "");
  const patch: TaskPatchInput = {};
  if (moved) {
    patch.project_id = projectId || null;
    patch.workspace_id = projectId
      ? null
      : (getWriteWorkspaceId(workspace, { isScopedToken }) ?? null);
  }
  if (moved || sectionId !== (task.section_id ?? ""))
    patch.section_id = sectionId || null;
  return patch;
}

/**
 * Task placement comes from OpenTodo. The other collections do not include task state.
 *   1. `own(wsId)`: default workspace for missing or unknown collection owners.
 *   2. Project: follows its root ancestor project's `workspace_id`.
 *   3. Task: the effective workspace returned by include_state.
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

    const wsId = this.own(this.topKnownProject(project).workspace_id);
    this.projectWorkspaceCache.set(project.id, wsId);
    return wsId;
  }

  private topKnownProject(project: Project): Project {
    const visited = new Set<string>();
    while (project.parent_id && !visited.has(project.id)) {
      visited.add(project.id);
      const parent = this.projectById.get(project.parent_id);
      if (!parent) break;
      project = parent;
    }
    return project;
  }

  // Unknown project ancestry or a foreign workspace cannot establish ownership.
  private knownWorkspace(item: Pick<Note, "project_id" | "workspace_id">) {
    let owner = item.workspace_id;
    if (item.project_id) {
      const project = this.projectById.get(item.project_id);
      if (!project) return undefined;
      const root = this.topKnownProject(project);
      if (root.parent_id) return undefined;
      owner = root.workspace_id;
    }
    if (!owner) return this.workspaces.find((w) => w.default)?.id;
    return this.knownWorkspaceIds.has(owner) ? owner : undefined;
  }

  getNoteWriteWorkspaceId(note: Note): string | undefined {
    return this.knownWorkspace(note);
  }

  // Live and saved rows can arrive before their state snapshot. Don't reuse
  // ownership from a snapshot with different placement, even for the same ID.
  getTaskState(task: Task | string) {
    if (typeof task === "string") return this.taskById.get(task)?.task_state;
    const cached = this.taskById.get(task.id);
    if (
      !cached ||
      (task.project_id ?? null) !== (cached.project_id ?? null) ||
      (task.parent_id ?? null) !== (cached.parent_id ?? null) ||
      (task.workspace_id ?? null) !== (cached.workspace_id ?? null)
    )
      return;
    return cached.task_state;
  }

  getTaskWorkspaceId(task: Task | string): string {
    const state =
      typeof task === "string"
        ? this.getTaskState(task)
        : (task.task_state ?? this.getTaskState(task));
    // A row that arrived after this snapshot has no known workspace yet.
    return state?.workspace_id ?? "";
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

  isRuleInWorkspace(rule: RoutineRule, workspaceId: string): boolean {
    if (workspaceId === ALL_WORKSPACES_ID) return true;
    if (!this.knownWorkspaceIds.has(workspaceId)) return false;
    // For personal rules, null/undefined workspace_id means "Every workspace"
    if (!rule.project_id && !rule.workspace_id) return true;
    return this.knownWorkspace(rule) === workspaceId;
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
      const owner = this.getTaskState(h.id)?.workspace_id;
      if (!owner) return false;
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
