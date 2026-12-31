import type { OpenTodoClient } from "../api/client";
import type {
  HabitDayState,
  HabitSummary,
  HabitLogInput,
  Task,
} from "../api/types";
import { requireWritableText } from "./e2ee";

// The form, one-click check-ins and the AI tool share one text boundary.
export async function submitHabitLog(
  client: OpenTodoClient,
  id: string,
  input: HabitLogInput,
) {
  if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Enter the check-in date as YYYY-MM-DD.");
  }
  if (input.note) requireWritableText(await client.getMe());
  return client.logHabit(id, input);
}

// The task collection already contains the individual check-ins. Index them
// once so every row can distinguish a skip or tiny check-in from a rest day.
export function habitCheckIns(tasks: readonly Task[], today: string) {
  const result = new Map<string, HabitDayState>();
  for (const t of tasks) {
    if (
      !t.series_id ||
      t.deleted_at ||
      !t.completed_at ||
      (t.occurrence_date ?? t.due?.date) !== today
    )
      continue;
    result.set(t.series_id, t.skipped ? "skipped" : t.tiny ? "tiny" : "done");
  }
  return result;
}

export function habitTodayState(
  h: HabitSummary,
  today: string,
  record?: HabitDayState,
): HabitDayState {
  if (record === "done" || record === "tiny" || record === "skipped")
    return record;
  if (h.amount && (h.today_amount ?? 0) >= h.amount) return "done";
  // A flexible target's pending flag already accounts for today's check-in.
  // For a scheduled habit it describes the next occurrence, even if in the future.
  if (h.target) {
    if (h.met || h.kept >= h.target) return "done";
  } else if (h.current_date && h.current_date > today) {
    return "upcoming";
  }
  if (!h.pending && !h.overdue) return record === "rest" ? "rest" : "done";
  return (h.today_amount ?? 0) > 0 ? "partial" : "pending";
}

export function isHabitDueToday(
  h: HabitSummary,
  today: string,
  record?: HabitDayState,
): boolean {
  const state = habitTodayState(h, today, record);
  return !h.graduated_at && (state === "pending" || state === "partial");
}

export function habitTargetProgress(h: HabitSummary): string {
  return `${h.kept} of ${h.target} this ${h.period}`;
}

export function optimisticHabitLog(
  h: HabitSummary,
  input: HabitLogInput,
  today: string,
): HabitSummary {
  if (input.state === "clear") {
    return {
      ...h,
      pending: true,
      current_date: today,
      today_amount: 0,
      met: false,
      kept: h.target ? Math.max(0, h.kept - 1) : h.kept,
    };
  }
  if (input.amount && h.amount) {
    const total = (h.today_amount ?? 0) + input.amount;
    return {
      ...h,
      today_amount: total,
      pending: total < h.amount,
      overdue: h.overdue && total < h.amount,
    };
  }
  return {
    ...h,
    pending: false,
    overdue: false,
    streak:
      input.state !== "skipped" && isHabitDueToday(h, today)
        ? h.streak + 1
        : h.streak,
  };
}
