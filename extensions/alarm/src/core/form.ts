import type { ParsedAlarm } from "./parser";
import { computeNextOccurrence } from "./recurrence";
import type { RecurrenceRule } from "./types";

export function resolveAlarmTime(
  p: ParsedAlarm,
  recurrence: RecurrenceRule,
  now: Date,
) {
  if (recurrence.kind === "none" && p.recurrence.kind === "none")
    return p.triggerAt;
  return computeNextOccurrence(
    p.hour,
    p.minute,
    p.second,
    recurrence,
    p.hasExplicitDate ? new Date(+p.triggerAt - 1) : now,
  );
}
