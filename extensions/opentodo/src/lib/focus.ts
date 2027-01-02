import type { OpenTodoClient } from "../api/client";
import type {
  ClosedListConfig,
  Project,
  Task,
  TimeEntry,
  Workspace,
} from "../api/types";
import { isTaskInToday } from "./dates";
import { isTaskAvailable } from "./urgency";
import { taskPlans } from "./work-blocks";
import {
  ALL_WORKSPACES_ID,
  isWorkspaceFeatureEnabled,
  WorkspacePartitioner,
} from "./workspaces";

function supportsFocus(workspace: Workspace) {
  return (
    isWorkspaceFeatureEnabled(workspace, "time-tracking") &&
    isWorkspaceFeatureEnabled(workspace, "focus")
  );
}

// A cached action can outlive a workspace move, deletion or a feature change.
// Regular Focus sessions also work without Calendar and work block support.
export async function checkFocusTask(
  client: OpenTodoClient,
  task: Task,
  signal: AbortSignal,
) {
  const workspaceId = task.task_state?.workspace_id;
  if (!workspaceId) throw new Error("Refresh to resolve the task workspace.");
  const [fresh, workspaces] = await Promise.all([
    client.openTaskInWorkspace(task.id, workspaceId, signal),
    client.listWorkspaces(signal),
  ]);
  const workspace = workspaces.find((w) => w.id === workspaceId);
  if (
    !workspace ||
    !supportsFocus(workspace) ||
    fresh.habit ||
    client.isWorkspaceScopedToken
  )
    throw new Error(
      "Focus is unavailable for this task. Refresh and try again.",
    );
}

export function focusChoices(
  partitioner: WorkspacePartitioner,
  data: {
    tasks: Task[];
    projects: Project[];
    pinnedId?: string;
    focusList?: ClosedListConfig | null;
  },
  scope: { workspaceId: string; projectId?: string },
  today: string,
  suggest: boolean,
) {
  const enabled = new Set(
    partitioner.workspaces
      .filter(
        (ws) =>
          (scope.workspaceId === ALL_WORKSPACES_ID ||
            scope.workspaceId === ws.id) &&
          supportsFocus(ws),
      )
      .map((ws) => ws.id),
  );
  const inactive = new Set(
    data.projects.filter((p) => p.archived || p.deleted_at).map((p) => p.id),
  );
  const tasks = partitioner
    .filterTasks(data.tasks, scope.workspaceId)
    .filter((t) => {
      if (
        t.completed_at ||
        t.deleted_at ||
        t.habit ||
        (t.project_id && inactive.has(t.project_id)) ||
        (scope.projectId && t.project_id !== scope.projectId)
      )
        return false;
      return enabled.has(partitioner.getTaskWorkspaceId(t));
    })
    .sort(
      (a, b) =>
        (a.priority ?? 4) - (b.priority ?? 4) ||
        (a.due?.date ?? "9999").localeCompare(b.due?.date ?? "9999"),
    );
  const available = tasks.filter(isTaskAvailable);
  const pinned = available.find((t) => t.id === data.pinnedId);
  const list = data.focusList;
  const picked =
    list?.focus_date === today
      ? list.focus
          ?.map((id) => available.find((t) => t.id === id))
          .find(Boolean)
      : undefined;
  let selected = pinned ?? (suggest ? picked : undefined);
  if (suggest && !selected) {
    const plans = taskPlans(available, partitioner.workspaces, today);
    selected = available.find((t) =>
      isTaskInToday(t, today, undefined, plans.has(t.id)),
    );
  }
  return { tasks, selected, disabled: enabled.size === 0 };
}

// OpenTodo only exposes native Focus metadata on reads. For a widget block
// each work stretch is a real time entry. Pauses never count toward elapsed time.
export interface FocusBlock {
  taskId: string;
  entryId: string | null;
  durationMs: number | null;
  elapsedMs: number;
}

export function activeBlock(
  block: FocusBlock | undefined,
  entry: TimeEntry | null,
) {
  if (!block || entry?.focus) return;
  if (!entry) return block.entryId === null ? block : undefined;
  return block.entryId === entry.id && block.taskId === entry.taskId
    ? block
    : undefined;
}

export function blockEnd(block: FocusBlock, entry: TimeEntry) {
  return block.durationMs === null
    ? undefined
    : entry.startedAt + block.durationMs - block.elapsedMs;
}

export function finishStretch(
  block: FocusBlock,
  entry: TimeEntry,
  now: number,
) {
  const endedAt = Math.max(
    entry.startedAt,
    Math.min(now, blockEnd(block, entry) ?? now),
  );
  const elapsedMs = block.elapsedMs + endedAt - entry.startedAt;
  const paused: FocusBlock | undefined =
    block.durationMs !== null && elapsedMs >= block.durationMs
      ? undefined
      : { ...block, entryId: null, elapsedMs };
  return { endedAt, paused };
}
