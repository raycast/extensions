import type { OpenTodoClient } from "../api/client";
import { requireTimeBlocks } from "../api/compatibility";
import type { Task, TimeBlock, Workspace } from "../api/types";
import { getLocalNowHHMM, getLocalToday, isTaskActiveOn } from "./dates";
import { isWorkspaceFeatureEnabled } from "./workspaces";

export const blockDurations = [30, 60, 90];

export function canPlan(task: Task) {
  return (
    !task.deleted_at &&
    !task.completed_at &&
    !task.habit &&
    !task.recurrence &&
    !task.series_id &&
    !task.due?.tz
  );
}

function start(block: TimeBlock) {
  return block.date + "T" + block.time;
}

function byTime(a: TimeBlock, b: TimeBlock) {
  return start(a).localeCompare(start(b)) || a.minutes - b.minutes;
}

export function sameBlock(a: TimeBlock, b: TimeBlock) {
  return a.date === b.date && a.time === b.time && a.minutes === b.minutes;
}

export function sameBlocks(a: TimeBlock[], b: TimeBlock[]) {
  return a.length === b.length && a.every((block, i) => sameBlock(block, b[i]));
}

function blockFields({ date, time, minutes }: TimeBlock) {
  return { date, time, minutes };
}

// Like OpenTodo, release only the additional slots that haven't started.
// The primary do-on date, deadline and historical blocks stay intact.
export function completionPatch(task: Task, completedAt: number | null) {
  const status = { completed_at: completedAt };
  if (!completedAt || !task.time_blocks?.length) return status;
  const started = task.time_blocks.filter(
    (block) => Date.parse(start(block)) <= completedAt,
  );
  return started.length === task.time_blocks.length
    ? status
    : { ...status, time_blocks: started.map(blockFields) };
}

export async function setTaskCompletion(
  client: OpenTodoClient,
  target: Task | string,
  completedAt: number | null,
) {
  const task =
    typeof target === "string"
      ? completedAt
        ? await client.getTask(target)
        : { id: target }
      : target;
  const patch = completionPatch(task, completedAt);
  if (
    completedAt &&
    typeof target !== "string" &&
    (await client.capabilities()).blocks
  ) {
    // A cached task may since have gained its first block. Recheck even
    // empty plans. Releasing slots also requires verified live ownership.
    const workspaceId = target.task_state?.workspace_id;
    if ("time_blocks" in patch && !workspaceId)
      throw new Error(
        "Refresh to resolve the workspace before releasing work blocks.",
      );
    const fresh =
      "time_blocks" in patch && workspaceId
        ? await client.openTaskInWorkspace(target.id, workspaceId)
        : await client.getTask(target.id);
    if (
      fresh.completed_at ||
      fresh.deleted_at ||
      !sameBlocks(target.time_blocks ?? [], fresh.time_blocks ?? [])
    )
      throw new Error(
        "The schedule changed. Refresh before completing this task.",
      );
  }
  return client.updateTask(task.id, patch);
}

// OpenTodo keeps the last block as the do-on date and estimate. The hard
// deadline is independent. A timed task without an estimate occupies 30 min.
export function workBlocks(task: Task): TimeBlock[] {
  const others = task.time_blocks ?? [];
  if (!task.due?.time || task.due.tz) return [...others].sort(byTime);
  const primary = {
    date: task.due.date,
    time: task.due.time,
    minutes: task.estimate_minutes || 30,
  };
  return [primary, ...others.filter((b) => !sameBlock(b, primary))].sort(
    byTime,
  );
}

// A task can have several blocks today even when its do-on date is later.
// Keep the full Task for actions, and use this projection only for display.
export function dailyPlan(task: Task, from: string, through = from) {
  const scheduled = workBlocks(task);
  const first = scheduled.find(
    (b) => b.date >= from && b.date <= through && isTaskActiveOn(task, b.date),
  );
  if (!first) return;
  const blocks = scheduled.filter((b) => b.date === first.date);
  return {
    first: blockFields(first),
    minutes: blocks.reduce((sum, b) => sum + b.minutes, 0),
    times: blocks.map((b) => b.time),
  };
}

export type DayPlans = Map<string, NonNullable<ReturnType<typeof dailyPlan>>>;

// Task lists show each task once, on its first scheduled day in the range.
// The Work Blocks agenda is the place to see each individual slot.
export function taskPlans(
  tasks: Task[],
  workspaces: Workspace[],
  from: string,
  through = from,
): DayPlans {
  const plans: DayPlans = new Map();
  const enabled = new Set(
    workspaces
      .filter((ws) => isWorkspaceFeatureEnabled(ws, "calendar"))
      .map((ws) => ws.id),
  );
  for (const task of tasks) {
    if (
      task.deleted_at ||
      task.completed_at ||
      task.habit ||
      (!task.time_blocks?.length && !task.due?.time) ||
      !enabled.has(task.task_state?.workspace_id ?? "")
    )
      continue;
    const plan = dailyPlan(task, from, through);
    if (plan) plans.set(task.id, plan);
  }
  return plans;
}

export function plannedMinutes(tasks: Task[], plans: DayPlans, day: string) {
  return tasks.reduce((sum, task) => {
    const plan = plans.get(task.id);
    if (plan) return sum + plan.minutes;
    // A start or deadline can surface a task before its scheduled work.
    // Preserve unscheduled estimates and same-day estimates on older servers.
    if (task.time_blocks?.length || (task.due?.time && task.due.date !== day))
      return sum;
    return sum + (task.estimate_minutes ?? 0);
  }, 0);
}

function overlaps(a: TimeBlock, b: TimeBlock, activeFrom?: string | null) {
  // Wall-clock times float with the user, including across clock changes.
  const at = Date.parse(start(a) + "Z");
  const bt = Date.parse(start(b) + "Z");
  // A later start can defer only part of an existing block. The end stays put.
  const from = activeFrom ? Date.parse(a.date + "T" + activeFrom + "Z") : at;
  return (
    Math.max(at, bt, from) <
    Math.min(at + a.minutes * 60000, bt + b.minutes * 60000)
  );
}

// Show an advisory for other tasks. Only overlaps within this task would
// make its split plan ambiguous. Never reveal another workspace's schedule.
export function conflictingTask(
  tasks: Task[],
  workspaceId: string,
  taskId: string,
  block: TimeBlock,
) {
  return tasks.find(
    (t) =>
      t.id !== taskId &&
      t.task_state?.workspace_id === workspaceId &&
      !t.completed_at &&
      !t.deleted_at &&
      !t.habit &&
      workBlocks(t).some(
        (b) =>
          isTaskActiveOn(t, b.date) &&
          overlaps(b, block, t.start === b.date ? t.start_time : undefined),
      ),
  );
}

export function planChange(
  task: Task,
  next: TimeBlock | null,
  replacing?: TimeBlock,
) {
  if (!canPlan(task))
    throw new Error(
      "Choose an open, non-repeating task without a fixed time zone.",
    );
  const blocks = workBlocks(task);
  if (replacing) {
    const index = blocks.findIndex((b) => sameBlock(b, replacing));
    if (index < 0)
      throw new Error("Work block changed. Refresh and try again.");
    blocks.splice(index, 1);
  }
  if (next) {
    requireTimeBlocks([next]);
    if (blocks.some((b) => overlaps(b, next)))
      throw new Error("This overlaps another block for this task.");
    if (blocks.length >= 21)
      throw new Error("A task can have at most 21 work blocks.");
    blocks.push(next);
  }
  const last = blocks.sort(byTime).pop();
  if (!last) throw new Error("Use Edit Task to clear its last do-on time.");
  if (blocks.some((b) => b.minutes > 1440))
    throw new Error(
      "Reduce the existing estimate to one day or less before splitting it.",
    );
  return {
    due: { date: last.date, time: last.time },
    estimate_minutes: last.minutes,
    time_blocks: blocks.map(blockFields),
    // The form previews and confirms moving Start before saving. Removing a
    // block or planning on/after the existing start never changes it.
    ...(next && !isTaskActiveOn(task, next.date, next.time)
      ? { start: next.date, start_time: null }
      : {}),
  };
}

export function plannedBlocks(
  tasks: Task[],
  today: string,
  todayOnly: boolean,
) {
  const now = getLocalNowHHMM();
  return tasks
    .filter((t) => !t.deleted_at && !t.completed_at && !t.habit)
    .flatMap((task) =>
      workBlocks(task)
        .filter((b) =>
          b.date === today
            ? isTaskActiveOn(task, today, now)
            : !todayOnly && b.date > today && isTaskActiveOn(task, b.date),
        )
        .map((block) => ({ task, block })),
    )
    .sort((a, b) => byTime(a.block, b.block));
}

export function focusAllowed(workspace: Workspace) {
  return (
    isWorkspaceFeatureEnabled(workspace, "calendar") &&
    isWorkspaceFeatureEnabled(workspace, "time-tracking") &&
    isWorkspaceFeatureEnabled(workspace, "focus")
  );
}

// time_blocks is a whole-list register. Recheck the fields that the preview
// depended on immediately before writing, without resending unrelated edits.
export async function checkPlan(
  client: OpenTodoClient,
  task: Task,
  workspaceId: string,
  focus?: TimeBlock,
  signal?: AbortSignal,
) {
  await client.requireFeature("blocks");
  const [fresh, workspaces] = await Promise.all([
    client.openTaskInWorkspace(task.id, workspaceId, signal),
    client.listWorkspaces(signal),
  ]);
  const workspace = workspaces.find((w) => w.id === workspaceId);
  if (!workspace || !isWorkspaceFeatureEnabled(workspace, "calendar"))
    throw new Error("Calendar is unavailable for this workspace.");
  if (focus) {
    if (!focusAllowed(workspace) || client.isWorkspaceScopedToken)
      throw new Error(
        "Focus requires time tracking and an account-wide token.",
      );
    if (
      !plannedBlocks([fresh], getLocalToday(), true).some(({ block }) =>
        sameBlock(block, focus),
      )
    )
      throw new Error(
        "This block is no longer scheduled for today. Refresh and try again.",
      );
    return;
  }
  const before = workBlocks(task);
  const current = workBlocks(fresh);
  if (
    !canPlan(fresh) ||
    (task.start ?? null) !== (fresh.start ?? null) ||
    (task.start_time ?? null) !== (fresh.start_time ?? null) ||
    task.due?.date !== fresh.due?.date ||
    (task.due?.time ?? null) !== (fresh.due?.time ?? null) ||
    (task.estimate_minutes ?? null) !== (fresh.estimate_minutes ?? null) ||
    (task.deadline ?? null) !== (fresh.deadline ?? null) ||
    !sameBlocks(before, current)
  )
    throw new Error(
      "The schedule changed on another device. Refresh and plan again.",
    );
}
