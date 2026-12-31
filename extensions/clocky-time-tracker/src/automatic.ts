import { Session, TrackingSettings, WorkCalendar } from "./types";
import {
  AUTO_PAUSE_MS,
  closeSessionAt,
  dayKey,
  getActiveSession,
  getDaySummary,
  getDayTarget,
  hasOverlappingSession,
  newSessionId,
} from "./utils";

const MINUTE = 60_000;
const END_AFTER = 60 * MINUTE;

export function trackingWindow(text: string, day: Date) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)\s*-\s*([01]\d|2[0-3]):([0-5]\d)$/.exec(text.trim());
  if (!match) return;
  const start = new Date(day).setHours(Number(match[1]), Number(match[2]), 0, 0);
  const end = new Date(day).setHours(Number(match[3]), Number(match[4]), 0, 0);
  if (end > start) return { start, end };
}

type Sample = {
  sessions: Session[];
  calendar: WorkCalendar;
  settings: TrackingSettings;
  window: string;
  now: Date;
  idleMs?: number;
  candidateIso?: string;
};

export function trackingPeriod({
  calendar,
  settings,
  window,
  now,
}: Pick<Sample, "window" | "now" | "settings" | "calendar">) {
  if (!settings.enabled) return { message: "Off" };
  if (settings.stoppedOn === dayKey(now)) return { message: "Stopped for today" };
  const hours = trackingWindow(window, now);
  if (!hours) return { message: "Check tracking window" };
  const target = getDayTarget(now, calendar);
  if (target.targetMs <= 0 || target.leave || now.getTime() < hours.start || now.getTime() >= hours.end) {
    return { message: "Outside work schedule" };
  }
  return { hours, targetMs: target.targetMs, message: "Waiting for activity" };
}

// An isolated input (unlocking the screen or dismissing an alert) must not start work.
function confirmActivity(sample: Sample, input: number, earliest: number) {
  const now = sample.now.getTime();
  if (input < earliest || now - input > 90_000) return {};
  const first = Date.parse(sample.candidateIso ?? "");
  if (first >= earliest && first <= input && now - first <= 3 * MINUTE) {
    if (input - first >= 30_000) return { start: new Date(first).toISOString() };
    return { candidateIso: sample.candidateIso };
  }
  return { candidateIso: new Date(input).toISOString() };
}

type Decision = { changed?: Session; checkpoint?: string; candidateIso?: string; message: string };

export function automaticStep(sample: Sample): Decision {
  const { sessions, now, idleMs } = sample;
  const active = getActiveSession(sessions);
  const { hours, targetMs, message } = trackingPeriod(sample);
  const time = now.getTime();
  const input = idleMs === undefined ? undefined : time - idleMs;
  const waiting = hours && input === undefined ? "Activity unavailable" : message;

  if (!active) {
    if (!hours || input === undefined) return { message: waiting };
    if (getDaySummary(sessions, now, now.toISOString()).totals.net >= targetMs) {
      return { message: "Target reached" };
    }
    const latestEnd = sessions.reduce((last, s) => (s.end ? Math.max(last, Date.parse(s.end)) : last), hours.start);
    const { start, candidateIso } = confirmActivity(sample, input, latestEnd);
    if (!start || hasOverlappingSession(sessions, new Date(start), null, undefined, now.toISOString())) {
      return { candidateIso, message: waiting };
    }
    return {
      changed: { id: newSessionId(), start, automatic: true, lastActivity: new Date(input).toISOString(), pauses: [] },
      message: "Tracking",
    };
  }

  if (!active.automatic || !active.lastActivity) return { message: "Manual session" };
  const pause = active.pauses?.find((p) => !p.end);
  const last = Date.parse(active.lastActivity);
  const started = Date.parse(active.start);
  const previousDay = dayKey(new Date(started)) !== dayKey(now);
  const away = time - last;
  const pauses = active.pauses?.map((p) => ({ ...p })) ?? [];
  const changed: Session = { ...active, pauses };
  const finish = (end: number, message: string) => {
    closeSessionAt(changed, new Date(Math.max(started, end)).toISOString());
    return { changed, message };
  };
  if (!hours) return finish(last, waiting);
  if (previousDay || (away >= END_AFTER && (!pause || pause.automatic))) {
    // The first input after a long sleep can also be the first observation of a new work block.
    const candidateIso =
      input === undefined
        ? undefined
        : confirmActivity({ ...sample, candidateIso: undefined }, input, Math.max(last + 1, hours.start)).candidateIso;
    return { ...finish(last, waiting), candidateIso };
  }
  if (pause && !pause.automatic) return { message: "Manual break" };
  if (input === undefined) return { message: waiting };

  // A refresh after sleep may see fresh input. Compare against the last confirmed activity first.
  // A new input shortly before this tick can still belong to the same uninterrupted block.
  const continuous = input - last < AUTO_PAUSE_MS && time - input < AUTO_PAUSE_MS;
  if (pause || !continuous) {
    const { start, candidateIso } = confirmActivity(sample, input, last + 1);
    const currentPause = pauses.find((p) => !p.end) ?? { start: active.lastActivity, automatic: true as const };
    if (!pause) pauses.push(currentPause);
    if (start) {
      currentPause.end = start;
      changed.lastActivity = new Date(input).toISOString();
      return { changed, message: "Tracking" };
    }
    return { changed: pause ? undefined : changed, candidateIso, message: "On break" };
  }
  if (input - last > 1000) {
    return { checkpoint: new Date(input).toISOString(), message: "Tracking" };
  }
  return { message: "Tracking" };
}
