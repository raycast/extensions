import type { Health, Phase, State, Status } from "./types.ts";

export const HEALTH_STALE_MS = 10_000;

export function isTerminalPhase(phase: Phase): boolean {
  return phase === "completed" || phase === "canceled";
}

export function isSessionActive(state: State | null): state is State {
  return state !== null && !isTerminalPhase(state.phase);
}

export function computeElapsedMs(state: State, now: number = Date.now()): number {
  if (state.runningSince === null) {
    return state.accumulatedMs;
  }
  const delta = Math.max(0, now - state.runningSince);
  const raw = state.accumulatedMs + delta;
  if (state.plan.config.durationMin !== null && state.phase === "running") {
    const cap = state.plan.config.durationMin * 60_000;
    return Math.min(raw, cap);
  }
  return raw;
}

export function computeRemainingMs(state: State, now: number = Date.now()): number | null {
  if (state.plan.config.durationMin === null) {
    return null;
  }
  const limitMs = state.plan.config.durationMin * 60_000;
  return Math.max(0, limitMs - computeElapsedMs(state, now));
}

export function displayRemainingSec(state: State, now: number = Date.now()): number | null {
  const rem = computeRemainingMs(state, now);
  if (rem === null) return null;
  return Math.ceil(rem / 1000);
}

export function formatMinutesSeconds(totalSeconds: number, prefix = ""): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${prefix}${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatSessionTimer(state: State, now: number = Date.now()): string {
  const remSec = displayRemainingSec(state, now);
  if (remSec !== null) {
    return formatMinutesSeconds(remSec);
  }
  const elapsedSec = Math.floor(computeElapsedMs(state, now) / 1000);
  return formatMinutesSeconds(elapsedSec, "+");
}

export function isSnoozed(state: State, now: number = Date.now()): boolean {
  return state.snoozeUntil !== null && now < state.snoozeUntil;
}

export function remainingSnoozeSec(state: State, now: number = Date.now()): number {
  if (state.snoozeUntil === null || now >= state.snoozeUntil) return 0;
  return Math.ceil((state.snoozeUntil - now) / 1000);
}

export function isHealthFresh(health: Health | null, state: State | null, now: number = Date.now()): boolean {
  if (!health || !state || isTerminalPhase(state.phase)) return false;
  if (health.id !== state.id) return false;
  return Math.abs(now - health.at) <= HEALTH_STALE_MS;
}

export function stateToPublicStatus(state: State | null, now: number = Date.now()): Status | null {
  if (!state || isTerminalPhase(state.phase)) {
    return null;
  }
  return {
    id: state.id,
    phase: state.phase,
    endsAt: state.endsAt,
    elapsedMs: computeElapsedMs(state, now),
    blockedCount: state.blockedCount,
    snoozeUntil: state.snoozeUntil,
    curtainVisible: state.curtainVisible,
  };
}
