import type { Task } from "../api/types";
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

/** Completed and deleted rows may have just changed optimistically. */
export function isTaskAvailable(task: Task): boolean {
  return (
    !task.completed_at &&
    !task.deleted_at &&
    task.task_state?.available === true
  );
}

export function isTaskBlocked(task: Task): boolean {
  return Boolean(
    task.task_state?.blocked || task.task_state?.waiting_in_sequence,
  );
}

export function computeUrgencyScore(
  task: Task,
  context: {
    today?: string;
    nowMs?: number;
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

  const blocksCount = task.task_state?.blocks ?? 0;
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

  if (isTaskBlocked(task)) {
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
