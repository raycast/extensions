import { Color, Icon, Image } from "@raycast/api";
import { formatDuration, formatRemaining } from "./duration";
import { isPaused, PAUSED_INDEFINITELY } from "./scheduler";
import { RuntimeState, Timeout } from "./types";

export interface TimeoutStatus {
  text: string;
  icon: Image.ImageLike;
  /** Seconds until the next break, when it is counting down. */
  secondsLeft?: number;
}

export function describeSchedule(timeout: Timeout): string {
  return `Every ${formatDuration(timeout.intervalSeconds)} · ${formatDuration(timeout.breakSeconds)} break`;
}

export function getTimeoutStatus(timeout: Timeout, state: RuntimeState, now = Date.now()): TimeoutStatus {
  const runtime = state.timeouts[timeout.id];
  if (!timeout.enabled) return { text: "Disabled", icon: { source: Icon.Circle, tintColor: Color.SecondaryText } };
  const active = state.activeBreak?.timeoutId === timeout.id ? state.activeBreak : undefined;
  if (active && active.startsAt > now) {
    // The break screen is queued and appears at `startsAt`.
    const secondsLeft = (active.startsAt - now) / 1000;
    return {
      text: `in ${formatRemaining(secondsLeft)}`,
      icon: { source: Icon.Clock, tintColor: Color.Orange },
      secondsLeft,
    };
  }
  if (active) return { text: "On break", icon: { source: Icon.Mug, tintColor: Color.Orange } };
  if (isPaused(state, now)) return { text: "Paused", icon: { source: Icon.Pause, tintColor: Color.Yellow } };
  if (!runtime || runtime.outsideSchedule) {
    return { text: "Outside schedule", icon: { source: Icon.Moon, tintColor: Color.SecondaryText } };
  }
  const secondsLeft = Math.max(0, (runtime.nextBreakAt - now) / 1000);
  const snoozed = runtime.snoozeCount > 0 ? " (snoozed)" : "";
  return {
    text: `in ${formatRemaining(secondsLeft)}${snoozed}`,
    icon: { source: Icon.Clock, tintColor: Color.Green },
    secondsLeft,
  };
}

export function describePause(state: RuntimeState, now = Date.now()): string | undefined {
  if (!isPaused(state, now)) return undefined;
  if (state.pausedUntil === PAUSED_INDEFINITELY) return "Paused until resumed";
  return `Paused for ${formatRemaining(((state.pausedUntil ?? now) - now) / 1000)}`;
}

/** The timeout whose break comes next, with its remaining seconds. */
export function getNextBreak(timeouts: Timeout[], state: RuntimeState, now = Date.now()) {
  let next: { timeout: Timeout; secondsLeft: number } | undefined;
  for (const timeout of timeouts) {
    const { secondsLeft } = getTimeoutStatus(timeout, state, now);
    if (secondsLeft === undefined) continue;
    if (!next || secondsLeft < next.secondsLeft) next = { timeout, secondsLeft };
  }
  return next;
}

export const PAUSE_OPTIONS: { title: string; minutes?: number }[] = [
  { title: "15 Minutes", minutes: 15 },
  { title: "30 Minutes", minutes: 30 },
  { title: "1 Hour", minutes: 60 },
  { title: "2 Hours", minutes: 120 },
  { title: "4 Hours", minutes: 240 },
  { title: "Until Resumed" },
];

/**
 * Whether a break is past due without a break screen, which means the background scheduler hasn't run in time
 * (macOS can delay it, e.g. after waking from sleep). A short grace period leaves room for the regular run.
 */
export function hasOverdueBreak(timeouts: Timeout[], state: RuntimeState, now = Date.now()): boolean {
  if (state.activeBreak || isPaused(state, now)) return false;
  return timeouts.some((timeout) => {
    const runtime = state.timeouts[timeout.id];
    return timeout.enabled && runtime && !runtime.outsideSchedule && runtime.nextBreakAt < now - 15_000;
  });
}
