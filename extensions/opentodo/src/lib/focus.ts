import type {
  ClosedListConfig,
  Project,
  Section,
  Task,
  TimeEntry,
} from "../api/types";
import { isTaskInToday } from "./dates";
import { computeTaskAvailability, isTaskAvailable } from "./urgency";
import {
  ALL_WORKSPACES_ID,
  isWorkspaceFeatureEnabled,
  WorkspacePartitioner,
} from "./workspaces";

export function focusChoices(
  partitioner: WorkspacePartitioner,
  data: {
    tasks: Task[];
    projects: Project[];
    sections: Section[];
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
          isWorkspaceFeatureEnabled(ws, "time-tracking") &&
          isWorkspaceFeatureEnabled(ws, "focus"),
      )
      .map((ws) => ws.id),
  );
  const availability = computeTaskAvailability(
    data.tasks,
    data.projects,
    data.sections,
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
  const available = tasks.filter((t) =>
    isTaskAvailable(t, availability, today),
  );
  const pinned = available.find((t) => t.id === data.pinnedId);
  const list = data.focusList;
  const picked =
    list?.focus_date === today
      ? list.focus
          ?.map((id) => available.find((t) => t.id === id))
          .find(Boolean)
      : undefined;
  const selected =
    pinned ??
    (suggest
      ? (picked ?? available.find((t) => isTaskInToday(t, today)))
      : undefined);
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
