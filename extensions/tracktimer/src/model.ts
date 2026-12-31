import type { TimeEntry } from "./api";

type TimerChoice = Pick<TimeEntry, "projectId" | "note" | "projectName" | "billable">;

export function timerTitle(timer: TimerChoice) {
  return timer.note?.trim() || timer.projectName;
}

function timerKey(timer: TimerChoice) {
  return JSON.stringify([timer.projectId, timerTitle(timer), timer.billable]);
}

export function recentEntries(entries: TimeEntry[], running: TimerChoice | null = null) {
  // Cached pages and optimistic starts can be ahead of or behind the running timer.
  const seen = new Set<string>();
  if (running) seen.add(timerKey(running));
  return entries.filter((entry) => {
    if (entry.status !== "completed") return false;
    const key = timerKey(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function duration(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

/** Older servers and cached entries may not include a resolved project color. */
export function displayColor(color: unknown): string {
  return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color) ? color : "#ff5c35";
}
