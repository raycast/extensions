import { nextDeparture } from "./journey";
import type { Connection } from "./types";

export const REFRESH_MS = 5 * 60 * 1000;
const MANUAL_REFRESH_MS = 60 * 1000;

export interface MenuState {
  key: string;
  connections: Connection[];
  /** Last successful fetch, 0 if none. */
  fetchedAt: number;
  attemptedAt: number;
  error?: string;
}

/** Background runs happen every minute; only fetch when the cached answer is old or used up. */
export function shouldFetch(state: MenuState | undefined, key: string, now: number, userInitiated: boolean): boolean {
  if (!state || state.key !== key) return true;
  const sinceAttempt = now - state.attemptedAt;
  if (userInitiated) return sinceAttempt >= MANUAL_REFRESH_MS;
  if (sinceAttempt >= REFRESH_MS) return true;
  // Everything cached has left: look again, but never right after a failed attempt.
  return !state.error && sinceAttempt >= MANUAL_REFRESH_MS && !nextDeparture(state.connections, now / 1000);
}
