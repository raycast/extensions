/**
 * Pure parsing and formatting helpers. Kept free of any Raycast / MCP imports
 * so they are trivially unit-testable.
 */
import { SubtaskInput } from "./types";

/**
 * Parse a human duration into minutes. Accepts:
 *   - a plain number → minutes ("90" → 90)
 *   - h:mm clock form ("1:15" → 75)
 *   - unit forms, combinable ("1h", "1hr", "30m", "30 min", "1h 30m", "1.5h")
 *   - Sunsama's MCP strings ("1 hours and 55 minutes", "0 minutes")
 * Returns null when the input can't be understood (empty or unrecognized).
 */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  // h:mm (e.g. 1:15 → 75)
  const clock = s.match(/^(\d+):([0-5]?\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);

  // bare number → minutes
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));

  // unit form: optional hours and/or minutes, in any order. The (?![a-z])
  // lookahead (instead of \b) lets concatenated units like "1hr30min" parse.
  const hours = s.match(/(\d+(?:\.\d+)?)\s*(?:hours|hour|hrs|hr|h)(?![a-z])/);
  const minutes = s.match(
    /(\d+(?:\.\d+)?)\s*(?:minutes|minute|mins|min|m)(?![a-z])/,
  );
  if (!hours && !minutes) return null;

  const total =
    (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
  return Math.round(total);
}

/** Format a minutes value as "45m", "1h", or "1h 30m". */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/**
 * Seconds elapsed since an ISO timer start, or 0 when there is no start (or
 * it doesn't parse) — a running timer with no known start has nothing to count.
 */
export function elapsedSeconds(
  timerStart: string | undefined,
  now: number,
): number {
  if (!timerStart) return 0;
  const start = Date.parse(timerStart);
  return Number.isNaN(start)
    ? 0
    : Math.max(0, Math.floor((now - start) / 1000));
}

/**
 * A task's tracked seconds as of `now`. Sunsama's total already counts the
 * running session up to when it was read, so only the time since then is
 * added — or since the timer started, if that came later. Parallel timers
 * split the time, so each gains a share of it.
 */
export function liveTrackedSeconds(
  task: {
    trackedSeconds: number;
    trackedAt?: number;
    timerStart?: string;
    timerShare?: number;
  },
  now: number,
): number {
  const sinceStart = elapsedSeconds(task.timerStart, now);
  const sinceRead =
    task.trackedAt === undefined
      ? sinceStart
      : Math.max(0, Math.floor((now - task.trackedAt) / 1000));
  return (
    task.trackedSeconds +
    Math.floor(Math.min(sinceStart, sinceRead) / (task.timerShare ?? 1))
  );
}

/** Format elapsed seconds as "h:mm:ss". */
export function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Check the minutes an AI tool was given, before anything is changed. */
export function checkMinutes(minutes: number, min = 0, max = Infinity): number {
  if (!Number.isInteger(minutes) || minutes < min || minutes > max) {
    throw new Error(
      max === Infinity
        ? `Give whole minutes, ${min} or more.`
        : `Give whole minutes from ${min} to ${max}.`,
    );
  }
  return minutes;
}

/**
 * The readable part of a tool's reply: its `message` when it answers in JSON,
 * the text itself otherwise.
 */
export function replyText(reply: string): string | undefined {
  try {
    const message = (JSON.parse(reply) as { message?: unknown } | null)
      ?.message;
    return typeof message === "string" ? message : undefined;
  } catch {
    return reply.trim() || undefined;
  }
}

/** Split a textarea into one subtask per non-empty line. */
export function parseSubtasks(raw: string): SubtaskInput[] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((title) => ({ title }));
}
