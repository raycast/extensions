import type { Project, Section, Task } from "../api/types";
import {
  daysBetween,
  getLocalToday,
  isTaskDeferred,
  isTaskSomeday,
} from "./dates";

export interface UrgencyPart {
  key:
    | "due"
    | "deadline"
    | "priority"
    | "blocks"
    | "age"
    | "timer"
    | "blocked"
    | "deferred"
    | "someday";
  label: string;
  value: number;
}

export interface UrgencyResult {
  score: number;
  parts: UrgencyPart[];
}

export interface TaskAvailabilityMap {
  /** OpenTodo's logical day and availability rules, when supplied. */
  availableIds?: Set<string>;
  /** Tasks blocked by at least one open live task in `blocked_by` */
  blockedByDepIds: Set<string>;
  /** Tasks waiting behind an earlier sibling in a sequential project/section/parent */
  waitingInSequenceIds: Set<string>;
  /** Map from task ID -> count of open live tasks that depend on it */
  blocksCountById: Map<string, number>;
}

const PRIORITY_WEIGHTS: Record<number, number> = {
  1: 6,
  2: 3.9,
  3: 1.8,
  4: 0,
};

function round2(x: number): number {
  return (Math.sign(x) * Math.round(Math.abs(x) * 100)) / 100;
}

/**
 * OpenTodo urgency proximity ramp:
 *  - <= -7 days (1+ week late): 1.0
 *  - >= +14 days (2+ weeks ahead): 0.2
 *  - Linear interpolation in between
 */
export function urgencyRamp(deltaDays: number): number {
  if (deltaDays <= -7) return 1;
  if (deltaDays >= 14) return 0.2;
  return 0.2 + (0.8 * (14 - deltaDays)) / 21;
}

/**
 * Computes dependency blocking and sequential flow availability across a set of tasks.
 */
export function computeTaskAvailability(
  tasks: Task[],
  projects: Project[],
  sections: Section[],
): TaskAvailabilityMap {
  if (tasks.length && tasks.every((t) => t.task_state)) {
    const availableIds = new Set<string>();
    const blockedByDepIds = new Set<string>();
    const waitingInSequenceIds = new Set<string>();
    const blocksCountById = new Map<string, number>();
    for (const { id, task_state } of tasks) {
      if (task_state?.available) availableIds.add(id);
      if (task_state?.blocked) blockedByDepIds.add(id);
      if (task_state?.waiting_in_sequence) waitingInSequenceIds.add(id);
      if (task_state?.blocks) blocksCountById.set(id, task_state.blocks);
    }
    return {
      availableIds,
      blockedByDepIds,
      waitingInSequenceIds,
      blocksCountById,
    };
  }

  // Older servers omit task_state. Keep built-in lists and Focus usable there.
  const openTasks = tasks.filter((t) => !t.completed_at && !t.deleted_at);
  const openById = new Map(openTasks.map((t) => [t.id, t]));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));

  const blockedByDepIds = new Set<string>();
  const blocksCountById = new Map<string, number>();

  for (const task of openTasks) {
    if (!task.blocked_by?.length) continue;
    for (const depId of task.blocked_by) {
      if (openById.has(depId)) {
        blockedByDepIds.add(task.id);
        blocksCountById.set(depId, (blocksCountById.get(depId) ?? 0) + 1);
      }
    }
  }

  const waitingInSequenceIds = new Set<string>();

  // Group open tasks by container (parent task OR project+section) to apply sequential flow
  const byParent = new Map<string, Task[]>();
  const byContainer = new Map<string, Task[]>();

  for (const task of openTasks) {
    if (task.habit) continue;
    if (task.parent_id && openById.has(task.parent_id)) {
      const list = byParent.get(task.parent_id) ?? [];
      list.push(task);
      byParent.set(task.parent_id, list);
      continue;
    }
    if (task.project_id) {
      const key = `${task.project_id}::${task.section_id ?? ""}`;
      const list = byContainer.get(key) ?? [];
      list.push(task);
      byContainer.set(key, list);
    }
  }

  const sortByPos = (a: Task, b: Task) =>
    (a.position ?? a.created_at ?? 0) - (b.position ?? b.created_at ?? 0);

  for (const [parentId, children] of byParent.entries()) {
    const parent = openById.get(parentId);
    if (parent?.flow_mode === "sequential" && children.length > 1) {
      children.sort(sortByPos);
      for (let i = 1; i < children.length; i++) {
        waitingInSequenceIds.add(children[i].id);
      }
    }
  }

  for (const [key, list] of byContainer.entries()) {
    if (list.length <= 1) continue;
    const [projectId, sectionId] = key.split("::");
    const project = projectById.get(projectId);
    const section = sectionId ? sectionById.get(sectionId) : undefined;
    const effectiveFlow =
      section?.flow_mode || project?.flow_mode || "parallel";
    if (effectiveFlow === "sequential") {
      list.sort(sortByPos);
      for (let i = 1; i < list.length; i++) {
        waitingInSequenceIds.add(list[i].id);
      }
    }
  }

  return { blockedByDepIds, waitingInSequenceIds, blocksCountById };
}

export function isTaskAvailable(
  task: Task,
  availability: TaskAvailabilityMap,
  today: string = getLocalToday(),
): boolean {
  if (task.completed_at || task.deleted_at) return false;
  if (availability.availableIds) return availability.availableIds.has(task.id);
  if (isTaskSomeday(task) || isTaskDeferred(task, today)) return false;
  if (availability.blockedByDepIds.has(task.id)) return false;
  if (availability.waitingInSequenceIds.has(task.id)) return false;
  return true;
}

export function computeUrgencyScore(
  task: Task,
  context: {
    today?: string;
    nowMs?: number;
    availability?: TaskAvailabilityMap;
    runningTimerTaskId?: string | null;
  } = {},
): UrgencyResult | null {
  if (task.completed_at || task.deleted_at) return null;
  const today = context.today ?? getLocalToday();
  const nowMs = context.nowMs ?? Date.now();
  const parts: UrgencyPart[] = [];

  const add = (key: UrgencyPart["key"], label: string, raw: number) => {
    const value = round2(raw);
    if (value !== 0) {
      parts.push({ key, label, value });
    }
  };

  if (task.due?.date) {
    const delta = daysBetween(today, task.due.date);
    if (delta !== null) {
      add("due", "Due date", 12 * urgencyRamp(delta));
    }
  }

  if (task.deadline) {
    const delta = daysBetween(today, task.deadline);
    if (delta !== null) {
      add("deadline", "Deadline", 8 * urgencyRamp(delta));
    }
  }

  const pWeight = PRIORITY_WEIGHTS[task.priority ?? 4] ?? 0;
  if (pWeight > 0) {
    add("priority", `Priority P${task.priority}`, pWeight);
  }

  const blocksCount = context.availability?.blocksCountById.get(task.id) ?? 0;
  if (blocksCount > 0) {
    add(
      "blocks",
      `Blocks ${blocksCount} open task${blocksCount === 1 ? "" : "s"}`,
      8,
    );
  }

  if (task.created_at && nowMs > task.created_at) {
    const ageDays = (nowMs - task.created_at) / 86_400_000;
    const ageScore = Math.min(2, (ageDays / 365) * 2);
    add("age", "Age", ageScore);
  }

  if (context.runningTimerTaskId && context.runningTimerTaskId === task.id) {
    add("timer", "Running timer", 4);
  }

  const isBlocked =
    context.availability?.blockedByDepIds.has(task.id) ||
    context.availability?.waitingInSequenceIds.has(task.id);
  if (isBlocked) {
    add("blocked", "Blocked / waiting", -5);
  }

  if (isTaskDeferred(task, today)) {
    add("deferred", "Starts later", -3);
  }

  if (isTaskSomeday(task)) {
    add("someday", "Someday", -6);
  }

  const score = round2(parts.reduce((sum, p) => sum + p.value, 0));
  return { score, parts };
}
