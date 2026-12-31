import { logger } from "@chrismessina/raycast-logger";
import { LEVEL_LABEL } from "./dps";
import type { Level } from "./dps";

/**
 * When the poll reads happen, measured from the end of a confirmed mode change. On the tested heater, Eco switches
 * to 1500 W about 3.4 s after the mode write, which is after setMode has returned, so this read-only follow-up checks
 * the level again a few times.
 */
const log = logger.child("[level-watch]");

export const LEVEL_POLLS_MS = [1500, 3000, 4500];

/** The whole watch, reads included, never runs longer than this. */
export const WATCH_DEADLINE_MS = 6000;

export interface WatchOptions {
  polls?: number[];
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  deadlineMs?: number;
}

const wait = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

/** A poll that would start with less than this left is skipped: a read needs time to connect and answer. */
export const MIN_READ_BUDGET_MS = 500;

export interface WatchResult<S> {
  /** The state where the level changed, otherwise the last successful read, or undefined if no read succeeded. */
  state?: S;
  /** True when a read failed or time ran out before a level change was seen. The state may then be stale. */
  failed: boolean;
}

/**
 * Read-only. `read` gets the time left in the watch and must end by then on its own (withDevice closes its
 * connection at that deadline), so no read is still running when this returns. Polls are scheduled against the start
 * time, and the whole watch, reads included, ends by the deadline. A failed or overrunning read ends the watch
 * quietly, because the mode change itself already succeeded, but it sets `failed` so callers don't trust older state.
 */
export async function watchStateChange<S extends { level: Level }>(
  before: Level,
  read: (budgetMs: number) => Promise<S>,
  {
    polls = LEVEL_POLLS_MS,
    sleep = wait,
    now = () => performance.now(),
    deadlineMs = WATCH_DEADLINE_MS,
  }: WatchOptions = {},
): Promise<WatchResult<S>> {
  const start = now();
  const deadline = start + deadlineMs;
  let latest: S | undefined;
  for (const at of polls) {
    if (start + at >= deadline) continue;
    await sleep(Math.max(0, start + at - now()));
    const remaining = deadline - now();
    if (remaining < MIN_READ_BUDGET_MS) {
      log.warn("Out of time, ending the watch", { atMs: at });
      return { state: latest, failed: true };
    }
    let state: S;
    try {
      state = await read(remaining);
    } catch {
      log.warn("Poll read failed, ending the watch", { atMs: at });
      return { state: latest, failed: true };
    }
    latest = state;
    log.debug("Poll", { atMs: at, level: state.level, before });
    if (state.level !== before) {
      log.debug("Level changed", { from: before, to: state.level });
      return { state, failed: false };
    }
  }
  log.debug("Level unchanged after the last poll", { level: before });
  return { state: latest, failed: false };
}

/** The note shown when the power level changed after a mode change. */
export function levelNote(state: { level: Level; power: boolean; heating: boolean }): string {
  // "Running at" is only true while the heater is actually heating; otherwise just report the setting.
  return state.power && state.heating
    ? `Heater is now running at ${LEVEL_LABEL[state.level]}`
    : `Power level changed to ${LEVEL_LABEL[state.level]}`;
}
