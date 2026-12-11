import type { RaycastRunningSession, RaycastSavedPassage } from "./types";

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
const FAVORITE_WEIGHT = 3;

export interface DeepWorkTimerDisplay {
  clockStartMs: number;
  durationMs: number;
  endsAtMs: number;
  pausedAtMs: number | null;
  isBellReached: boolean;
}

/**
 * Mirrors native `SurfaceSnapshot.Running`:
 * - `clockStart = started + pausedSeconds`
 * - `plannedEnd = clockStart + plannedMinutes * 60s`
 * - `pausedAt` freezes the Raycast timer at that exact moment.
 */
export function computeDeepWorkTimer(running: RaycastRunningSession, nowMs: number = Date.now()): DeepWorkTimerDisplay {
  const startedMs = Date.parse(running.started);
  const pausedMs = Math.max(0, running.pausedSeconds) * 1000;
  const clockStartMs = startedMs + pausedMs;
  const durationMs = Math.max(1, running.plannedMinutes) * 60 * 1000;
  const endsAtMs = clockStartMs + durationMs;
  const pausedAtMs = running.pausedAt ? Date.parse(running.pausedAt) : null;
  const effectiveNow = pausedAtMs ?? nowMs;
  return {
    clockStartMs,
    durationMs,
    endsAtMs,
    pausedAtMs,
    isBellReached: effectiveNow >= endsAtMs,
  };
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${hours}h` : `${hours}h ${rem}m`;
}

/** Formats an ISO instant or local ISO timestamp as a short clock time (e.g. "2:30 PM"). */
export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}

/**
 * Calm deterministic four-hour passage rotation mirroring native `SavedQuoteWidget.swift`:
 * Favorites receive 3x weight when showing all passages.
 */
export function pickSavedPassage(
  passages: RaycastSavedPassage[],
  filter: "all" | "favorites",
  nowMs: number = Date.now(),
  manualOffset: number = 0,
): RaycastSavedPassage | null {
  const eligible = filter === "favorites" ? passages.filter((p) => p.isFavorite) : passages;
  if (eligible.length === 0) return null;

  const pool: RaycastSavedPassage[] = [];
  for (const passage of eligible) {
    const weight = filter === "all" && passage.isFavorite ? FAVORITE_WEIGHT : 1;
    for (let i = 0; i < weight; i += 1) {
      pool.push(passage);
    }
  }

  const slot = Math.floor(nowMs / FOUR_HOURS_MS);
  const index = (((slot + manualOffset) % pool.length) + pool.length) % pool.length;
  return pool[index] ?? eligible[0];
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
