import type { HistoryEntry, Timer } from "@perspectask/sdk";
import { PRIORITY_LABELS, STATUS_LABELS, TaskPriority, TaskStatus, deadlineLabel } from "./tasks";

/** 00:22, 01:20, and 01:21:03 once there are hours. */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
}

export function elapsedSeconds(
  timer: Pick<Timer, "started_at" | "ended_at" | "duration" | "running">,
  now: Date = new Date(),
) {
  if (!timer.running && typeof timer.duration === "number") return timer.duration;
  const end = timer.ended_at ? Date.parse(timer.ended_at) : now.getTime();
  return Math.max(0, (end - Date.parse(timer.started_at)) / 1000);
}

/** The part of a timer after local midnight, for "Tracked Today". */
export function secondsToday(timer: Pick<Timer, "started_at" | "ended_at">, now: Date = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const start = Math.max(Date.parse(timer.started_at), midnight);
  const end = timer.ended_at ? Date.parse(timer.ended_at) : now.getTime();
  return Math.max(0, (end - start) / 1000);
}

/** Local midnight with its UTC offset, so "worked today" follows the user's clock. */
export function localDayStart(now: Date = new Date()): string {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = -midnight.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const pad = (value: number) => String(Math.floor(Math.abs(value))).padStart(2, "0");
  const date = `${midnight.getFullYear()}-${pad(midnight.getMonth() + 1)}-${pad(midnight.getDate())}`;
  return `${date}T00:00:00${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}

/** The time picker in Raycast's forms works in local time; the API wants an ISO timestamp. */
export function validateTimerEdit(start: Date | null, end: Date | null, now: Date = new Date()) {
  const errors: { startedAt?: string; endedAt?: string } = {};
  if (!start) errors.startedAt = "Pick when the timer started";
  if (start && start > now) errors.startedAt = "The start can't be in the future";
  if (start && end && end <= start) errors.endedAt = "The end has to be after the start";
  if (end && end > now) errors.endedAt = "The end can't be in the future";
  return errors;
}

function priorityText(value: string | undefined) {
  return value ? (PRIORITY_LABELS[Number(value) as TaskPriority] ?? value) : PRIORITY_LABELS[0];
}

function statusText(value: string | undefined) {
  return value ? (STATUS_LABELS[value as TaskStatus] ?? value) : "Active";
}

/** One line per history entry, in the words the web app uses. */
export function describeChange(entry: Pick<HistoryEntry, "action" | "old" | "new">): string {
  switch (entry.action) {
    case "created":
      return "Created";
    case "status":
      return `Status: ${statusText(entry.old)} → ${statusText(entry.new)}`;
    case "priority":
      return `Priority: ${priorityText(entry.old)} → ${priorityText(entry.new)}`;
    case "scheduled":
      return `Deadline: ${deadlineLabel(entry.old)} → ${deadlineLabel(entry.new)}`;
    case "parent_added":
      return "Added to a parent task";
    case "parent_removed":
      return "Removed from a parent task";
    case "title":
      return "Title changed";
    case "description":
      return "Description changed";
    case "encryption":
      return entry.new === "true" ? "Encrypted" : "Decrypted";
    default:
      return entry.action;
  }
}
