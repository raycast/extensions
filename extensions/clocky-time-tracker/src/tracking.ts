import { getPreferenceValues, launchCommand, LaunchType } from "@raycast/api";
import { readIdleTime } from "./activity";
import { automaticStep, trackingPeriod } from "./automatic";
import {
  getForgotThresholds,
  getSessions,
  getReminders,
  getTrackingState,
  getTrackingSettings,
  getWorkCalendar,
  withDataLock,
  saveReminders,
  saveTrackingState,
  saveTrackingSettings,
  stopTrackingToday,
} from "./storage";
import { Session, ReminderState, TrackingSettings, TrackingState } from "./types";
import {
  closeSessionAt,
  dayKey,
  detectTickGapMs,
  formatDelta,
  isTrackingStale,
  msToClock,
  getActiveSession,
  getForgotClockOutSuggestion,
  isoNow,
  newSessionId,
  sessionEnd,
} from "./utils";

export function toggleBreak(session: Session, now = isoNow()) {
  const pauses = (session.pauses ??= []);
  const open = pauses.find((pause) => !pause.end);
  if (open) open.end = now;
  else pauses.push({ start: now });
  if (session.automatic) session.lastActivity = now;
  return open ? "Resumed session" : "Paused session";
}

function finishWork(session: Session, now: Date) {
  const idlePause = session.pauses?.find((p) => p.automatic && !p.end);
  closeSessionAt(session, idlePause?.start ?? sessionEnd(session, now.toISOString()));
}

export function clockOut(expectedId: string) {
  return withDataLock(async ({ saveSessions }) => {
    const sessions = await getSessions();
    const active = getActiveSession(sessions);
    if (!active || active.id !== expectedId) throw new Error("Active session changed");
    const now = new Date();
    finishWork(active, now);
    await saveSessions(sessions);
    await stopTrackingToday(now);
    return { sessions, activeSession: active, now };
  });
}

export function toggleActivePause() {
  return withDataLock(async ({ saveSessions }) => {
    const sessions = await getSessions();
    const active = getActiveSession(sessions);
    if (!active) throw new Error("No active session to pause or resume");
    const message = toggleBreak(active);
    await saveSessions(sessions);
    return message;
  });
}

export async function menuAction(action: "start" | "pause" | "finish" | "countBreak" | "gap", expectedId?: string) {
  if (action === "finish") {
    if (!expectedId) throw new Error("Session changed");
    await clockOut(expectedId);
    return;
  }
  return withDataLock(async ({ saveSessions }) => {
    const sessions = await getSessions();
    const active = getActiveSession(sessions);
    const now = new Date();
    if (action === "start") {
      if (active) throw new Error("Already clocked in");
      sessions.push({ id: newSessionId(), start: now.toISOString(), pauses: [] });
    } else {
      if (!active || active.id !== expectedId) throw new Error("Session changed");
      if (action === "pause") toggleBreak(active, now.toISOString());
      if (action === "countBreak") {
        const last = active.pauses?.at(-1);
        if (!last?.automatic || !active.automatic) throw new Error("Break changed");
        active.pauses?.pop();
        active.lastActivity = now.toISOString();
      }
      if (action === "gap") {
        const gap = (await getReminders()).pendingGap;
        if (!gap || gap.sessionId !== active.id || Date.parse(active.start) > Date.parse(gap.suggestedEndIso)) {
          throw new Error("Suggestion expired");
        }
        closeSessionAt(active, gap.suggestedEndIso);
      }
    }
    await saveSessions(sessions);
    if (action === "gap") await stopTrackingToday(now);
  });
}

function updateReminders(state: ReminderState, active: Session | undefined, nowIso: string, threshold: number) {
  const last = state.lastTickIso;
  const gap = last ? detectTickGapMs(last, nowIso) : 0;
  if (!state.awakeSinceIso || gap >= 180_000 || (state.activeId && !active)) state.awakeSinceIso = nowIso;
  if (
    !active ||
    active.automatic ||
    state.pendingGap?.sessionId !== active.id ||
    Date.parse(state.pendingGap.suggestedEndIso) < Date.parse(active.start)
  )
    state.pendingGap = undefined;
  if (active && !active.automatic && last && gap >= 180_000) {
    const suggestion = getForgotClockOutSuggestion(active, last, nowIso, threshold);
    if (suggestion?.shouldFlag) state.pendingGap = { sessionId: active.id, suggestedEndIso: last, gapMs: gap };
  }
  state.lastTickIso = nowIso;
  state.activeId = active?.id;
}

function trackingWindowPreference() {
  return getPreferenceValues<Preferences>().automaticTrackingWindow || "07:00-19:00";
}

// Only the no-view command samples Mac activity and advances automatic sessions.
export async function runTrackingTick() {
  const settings = await getTrackingSettings();
  if (!settings.enabled) return;
  const calendar = await getWorkCalendar();
  const window = trackingWindowPreference();
  const { hours } = trackingPeriod({ calendar, settings, window, now: new Date() });
  const idleMs = hours ? await readIdleTime() : undefined;
  // A stop or manual edit made during the OS probe takes precedence.
  const sampledAt = Date.now();
  return withDataLock(async ({ saveSessions, loadCalendar }) => {
    const currentCalendar = await loadCalendar();
    const [sessions, current, state] = await Promise.all([getSessions(), getTrackingSettings(), getTrackingState()]);
    if (!current.enabled || current.stoppedOn !== settings.stoppedOn) return;
    const now = new Date();
    const decision = automaticStep({
      sessions,
      calendar: currentCalendar,
      settings: current,
      window,
      now,
      idleMs: idleMs === undefined ? undefined : idleMs + Math.max(0, now.getTime() - sampledAt),
      candidateIso: state.candidateIso,
    });
    const changed = decision.changed;
    if (changed) {
      const index = sessions.findIndex((s) => s.id === changed.id);
      if (index < 0) sessions.push(changed);
      else sessions[index] = changed;
      await saveSessions(sessions);
    }
    const active = getActiveSession(sessions);
    if (active && decision.checkpoint) active.lastActivity = decision.checkpoint;
    await saveTrackingState({
      lastRunIso: now.toISOString(),
      activeId: active?.id,
      lastActivity: active?.lastActivity,
      candidateIso: decision.candidateIso,
      message: decision.message,
    });
    return decision.message;
  });
}

export async function configureTracking(settings: TrackingSettings) {
  return withDataLock(async ({ saveSessions }) => {
    if (!settings.enabled || settings.stoppedOn === dayKey()) {
      const sessions = await getSessions();
      const active = getActiveSession(sessions);
      if (active?.automatic && active.lastActivity) {
        closeSessionAt(active, active.lastActivity);
        await saveSessions(sessions);
      }
    }
    const state = await getTrackingState();
    await saveTrackingState({ ...state, candidateIso: undefined, message: undefined });
    await saveTrackingSettings(settings);
  });
}

export function trackingStatus(settings: TrackingSettings, state: TrackingState, now: Date) {
  const stopped = settings.enabled && settings.stoppedOn === dayKey(now);
  const stale = settings.enabled && !stopped && isTrackingStale(state.lastRunIso, now.toISOString());
  const message = !settings.enabled
    ? "Off"
    : stopped
      ? "Stopped for today"
      : stale
        ? "Check Background Refresh"
        : (state.message ?? "Waiting for activity");
  return { settings, stopped, stale, message };
}

export function trackingActions(status: ReturnType<typeof trackingStatus>, active?: Session) {
  const actions: { title: string; run: () => Promise<void> }[] = [];
  if (!status.settings.enabled || status.stale) {
    actions.push({
      title: status.stale ? "Restart Automatic Tracking" : "Enable Automatic Tracking",
      run: () => launchCommand({ name: "automatic-tracking", type: LaunchType.UserInitiated }),
    });
  }
  if (status.settings.enabled) {
    actions.push({
      title: status.stopped ? "Allow Automatic Tracking Today" : "Stop for Today",
      run: () => configureTracking({ enabled: true, stoppedOn: status.stopped ? undefined : dayKey() }),
    });
    actions.push({ title: "Disable Automatic Tracking", run: () => configureTracking({ enabled: false }) });
  }
  const lastBreak = active?.pauses?.at(-1);
  if (active?.automatic && lastBreak?.automatic) {
    actions.push({
      title: "Count Last Automatic Break as Work",
      run: () => menuAction("countBreak", active.id),
    });
  }
  return actions;
}

export function menuTitle(display: Preferences["menuBarDisplay"] | undefined, net: number, balance?: number) {
  if (display === "worked") return msToClock(net);
  if (display === "overtime" && balance !== undefined) return formatDelta(balance);
  return undefined;
}

// Menu refreshes maintain only manual reminders, never the activity checkpoint.
export async function loadStatus() {
  return withDataLock(async ({ loadClocky }) => {
    const { sessions, calendar, account, settings, tracking, now } = await loadClocky();
    const [thresholds, state] = await Promise.all([getForgotThresholds(), getReminders()]);
    updateReminders(state, getActiveSession(sessions), now.toISOString(), thresholds.forgotClockOutMs);
    await saveReminders(state);
    return {
      sessions,
      calendar,
      account,
      thresholds,
      state,
      status: trackingStatus(settings, tracking, now),
      window: trackingWindowPreference(),
      now,
    };
  });
}
