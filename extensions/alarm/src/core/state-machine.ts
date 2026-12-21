import { randomUUID } from "node:crypto";
import type { Alarm, AlarmSettings, AlarmStatus } from "./types";
import type { ParsedAlarm } from "./parser";
import { computeNextOccurrence, latestOccurrence } from "./recurrence";
export const makeTriggerToken = () => randomUUID();
type Fields = Pick<
  ParsedAlarm,
  "title" | "tags" | "hour" | "minute" | "second" | "recurrence" | "triggerAt"
>;
export function createAlarmFromFields(
  { triggerAt, ...fields }: Fields,
  now = new Date(),
): Alarm {
  return {
    ...fields,
    id: randomUUID(),
    enabled: true,
    status: "scheduled",
    nextTriggerAt: triggerAt.toISOString(),
    scheduledFor:
      fields.recurrence.kind === "none" ? triggerAt.toISOString() : null,
    triggerToken: makeTriggerToken(),
    autoSnoozeCount: 0,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}
export function createAlarmFromParsed(p: ParsedAlarm, now = new Date()) {
  const { title, tags, hour, minute, second, recurrence, triggerAt } = p;
  return createAlarmFromFields(
    { title, tags, hour, minute, second, recurrence, triggerAt },
    now,
  );
}
function next(a: Alarm, now: Date) {
  return computeNextOccurrence(a.hour, a.minute, a.second, a.recurrence, now);
}
function preservedDate(a: Alarm, now: Date) {
  if (a.recurrence.kind !== "none" || !a.scheduledFor) return null;
  const saved = new Date(a.scheduledFor);
  return !Number.isNaN(+saved) && +saved > +now ? saved : null;
}
function transition(
  a: Alarm,
  status: AlarmStatus,
  date: Date | null,
  now: Date,
): Alarm {
  const scheduledFor =
    a.recurrence.kind !== "none"
      ? null
      : status === "scheduled"
        ? (date?.toISOString() ?? null)
        : status === "disabled"
          ? (a.scheduledFor ??
            (a.status === "scheduled" ? a.nextTriggerAt : null))
          : status === "completed" || status === "missed"
            ? null
            : (a.scheduledFor ?? null);
  return {
    ...a,
    status,
    enabled: !!date,
    nextTriggerAt: date?.toISOString() ?? null,
    scheduledFor,
    triggerToken: date ? makeTriggerToken() : null,
    updatedAt: now.toISOString(),
    autoSnoozeCount: 0,
    ringingSince: null,
    ringingSessionId: null,
    skippedUntil: null,
    completedAt: status === "completed" ? now.toISOString() : null,
  };
}
export function startRinging(a: Alarm, session: string, now: Date): Alarm {
  return {
    ...a,
    status: "ringing",
    ringingSessionId: session,
    ringingSince: now.toISOString(),
    lastTriggeredAt: now.toISOString(),
    updatedAt: now.toISOString(),
    skippedUntil: null,
  };
}
export function dismissAlarm(a: Alarm, now = new Date()) {
  return a.recurrence.kind === "none"
    ? transition(a, "completed", null, now)
    : transition(a, "scheduled", next(a, now), now);
}
function miss(a: Alarm, now: Date) {
  return {
    ...(a.recurrence.kind === "none"
      ? transition(a, "missed", null, now)
      : dismissAlarm(a, now)),
    lastMissedAt: now.toISOString(),
  };
}
export function snoozeAlarm(
  a: Alarm,
  minutes: number,
  now = new Date(),
  automatic = false,
) {
  const candidate = new Date(+now + minutes * 60000);
  if (a.recurrence.kind !== "none" && candidate >= next(a, now))
    return dismissAlarm(a, now);
  return {
    ...transition(a, automatic ? "auto_snoozing" : "snoozed", candidate, now),
    autoSnoozeCount: automatic ? a.autoSnoozeCount + 1 : 0,
  };
}
export function autoSnoozeOrMissAlarm(
  a: Alarm,
  s: AlarmSettings,
  now = new Date(),
) {
  const max = a.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount;
  return (a.autoSnoozeEnabled ?? s.autoSnoozeEnabled) &&
    (max === "unlimited" || a.autoSnoozeCount < max)
    ? snoozeAlarm(
        a,
        a.autoSnoozeIntervalMinutes ?? s.autoSnoozeIntervalMinutes,
        now,
        true,
      )
    : miss(a, now);
}
export function toggleAlarm(a: Alarm, now = new Date()) {
  return a.enabled
    ? transition(a, "disabled", null, now)
    : transition(a, "scheduled", preservedDate(a, now) ?? next(a, now), now);
}
export function skipNextOccurrence(a: Alarm, now = new Date()) {
  if (!a.enabled || !a.nextTriggerAt || a.recurrence.kind === "none") return a;
  return {
    ...transition(a, "scheduled", next(a, new Date(a.nextTriggerAt)), now),
    skippedUntil: a.nextTriggerAt,
  };
}
export function reconcileAlarms(
  rows: Alarm[],
  s: AlarmSettings,
  now: Date,
  liveSession: string | null,
) {
  return rows.map((a) => {
    if (!a.enabled || !a.nextTriggerAt) return a;
    if (a.status === "ringing") {
      if (
        (liveSession && a.ringingSessionId === liveSession) ||
        +now - Date.parse(a.ringingSince ?? a.updatedAt) < 5000
      )
        return a;
      if (+now - Date.parse(a.nextTriggerAt) <= 43200000)
        return autoSnoozeOrMissAlarm(a, s, now);
    }
    if (+now - Date.parse(a.nextTriggerAt) <= 43200000) return a;
    if (a.recurrence.kind !== "none") {
      const latest = latestOccurrence(
        a.hour,
        a.minute,
        a.second,
        a.recurrence,
        now,
      );
      if (+now - +latest <= 43200000)
        return {
          ...transition(a, "scheduled", latest, now),
          lastMissedAt: now.toISOString(),
        };
    }
    return miss(a, now);
  });
}
export const scheduled = (rows: Alarm[]) =>
  rows
    .filter((a) => a.enabled && a.nextTriggerAt && a.status !== "ringing")
    .sort(
      (a, b) => Date.parse(a.nextTriggerAt!) - Date.parse(b.nextTriggerAt!),
    );
export const findNextScheduledAlarm = (rows: Alarm[]) => scheduled(rows)[0];
export const findDueAlarms = (rows: Alarm[], now: Date) =>
  scheduled(rows).filter((a) => Date.parse(a.nextTriggerAt!) <= +now);

type FormPatch = { hasExplicitDate?: boolean; isRelative?: boolean } & Partial<
  Fields &
    Pick<
      Alarm,
      | "sound"
      | "volume"
      | "autoSnoozeEnabled"
      | "autoSnoozeIntervalMinutes"
      | "autoSnoozeMaxCount"
    >
>;
export function updateAlarmFromForm(
  existing: Alarm,
  { triggerAt, hasExplicitDate, isRelative, ...patch }: FormPatch,
  now = new Date(),
) {
  const edited = { ...existing, ...patch, updatedAt: now.toISOString() };
  const days = (a: Alarm) =>
    [...new Set(a.recurrence.daysOfWeek)].sort().join();
  if (
    edited.hour === existing.hour &&
    edited.minute === existing.minute &&
    edited.second === existing.second &&
    edited.recurrence.kind === existing.recurrence.kind &&
    days(edited) === days(existing) &&
    !isRelative &&
    (!hasExplicitDate ||
      triggerAt?.toISOString() ===
        (existing.nextTriggerAt ?? existing.scheduledFor))
  )
    return edited;
  if (existing.enabled)
    return transition(edited, "scheduled", triggerAt ?? next(edited, now), now);
  return {
    ...transition(edited, "disabled", null, now),
    scheduledFor:
      edited.recurrence.kind === "none"
        ? (triggerAt?.toISOString() ?? null)
        : null,
  };
}
