import { asRecord, firstString } from "../api/objects";
import type { FocusSession } from "../api/types";

export function priorityLabel(priority?: number): "Low" | "Medium" | "High" | undefined {
  if (priority === 1) return "Low";
  if (priority === 2) return "Medium";
  if (priority === 3) return "High";
  return undefined;
}

export function formatDuration(seconds: number | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "0m";
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function formatCount(value: number | undefined, singular: string, plural = `${singular}s`): string {
  const count = value ?? 0;
  return `${count} ${count === 1 ? singular : plural}`;
}

export function recurrenceLabel(value: unknown): string {
  if (value == null || value === false) return "Does not repeat";
  if (typeof value === "string") return value.trim() || "Repeats";
  if (typeof value !== "object") return "Repeats";
  const record = asRecord(value);
  if (!record) return "Repeats";
  const frequency = firstString(record, ["frequency", "freq", "interval_unit", "unit", "rrule", "rule"]);
  const interval = typeof record.interval === "number" ? record.interval : undefined;
  if (frequency) {
    const unit = frequency.toLowerCase();
    if (interval && interval > 1) return `Every ${interval} ${unit.replace(/ly$/, "")}s`;
    if (unit === "daily" || unit === "day") return "Daily";
    if (unit === "weekly" || unit === "week") return "Weekly";
    if (unit === "monthly" || unit === "month") return "Monthly";
    if (unit === "yearly" || unit === "year") return "Yearly";
    return frequency;
  }
  const keys = Object.keys(record);
  if (!keys.length) return "Repeats";
  return keys
    .slice(0, 6)
    .map((key) => `${key}: ${String(record[key])}`)
    .join(", ");
}

export function streakLabel(streak: number | undefined): string {
  if (!streak) return "No streak";
  return streak === 1 ? "1-day streak" : `${streak}-day streak`;
}

export function sessionElapsed(session: FocusSession, now = Date.now()): number | undefined {
  if (typeof session.elapsedSeconds === "number") return session.elapsedSeconds;
  if (typeof session.startedAtMs === "number") return Math.max(0, Math.round((now - session.startedAtMs) / 1000));
  return undefined;
}

export function isActiveSession(session: FocusSession | undefined): session is FocusSession {
  if (!session) return false;
  if (session.status && !["running", "active", "paused"].includes(session.status.toLowerCase())) return false;
  return Boolean(session.id || session.taskText || session.elapsedSeconds != null || session.startedAtMs != null);
}

export function sessionStateLabel(session: FocusSession): string {
  if (session.paused || session.status?.toLowerCase() === "paused") return "Paused";
  return "Running";
}
