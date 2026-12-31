import { useCallback, useEffect, useState } from "react";
import { Cache } from "@raycast/api";
import { RateLimit } from "../RedditApi/Api";

/**
 * Tracks a countdown to the moment Reddit will accept another request.
 *
 * Reddit's Atom feed allows roughly one request per minute **per IP** and answers
 * an exhausted budget with an *empty-bodied* 429 — which would otherwise render
 * as "no results" rather than as a rate limit.
 *
 * The deadline lives in the Raycast `Cache` (shared across commands on disk), not
 * in module scope: each Raycast command runs as its **own process**, so a
 * module-level variable is per-command memory. But the cache's own change
 * notifications are also per-process — a write in "Search Reddit" does NOT wake a
 * "Search Subreddits" instance that was already open. So this hook does not trust
 * a cached React value across processes: it **re-reads the cache on a 1s poll**,
 * which is what lets an already-open command pick up another command's cooldown
 * (the cross-process case a subscription/`useCachedState` would miss).
 */
const CACHE_KEY = "redditRateLimitDeadline";
const cache = new Cache({ namespace: "rate-limit" });

/**
 * How long a provisional request reservation holds the shared slot while a request
 * is in flight. Matches the ~1 request/minute window: if the response never lands
 * (crash, killed command), the reservation self-expires rather than wedging the
 * cooldown forever, and it's the same length a spent-budget response would set.
 */
const RESERVATION_MS = 60_000;

/** Disambiguates reservation tokens minted within the same millisecond. */
let reservationCounter = 0;

/**
 * The shared cooldown state. `provisional` marks a slot RESERVED for an in-flight
 * request (releasable by its owner via `token` if the request fails or the budget
 * turns out to remain); a non-provisional deadline is a CONFIRMED cooldown from a
 * spent budget / 429, which no one releases early.
 */
interface CooldownState {
  deadline: number;
  provisional: boolean;
  token: string;
}

function readState(): CooldownState {
  const raw = cache.get(CACHE_KEY);
  if (!raw) {
    return { deadline: 0, provisional: false, token: "" };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CooldownState>;
    const deadline = Number(parsed.deadline);
    return {
      deadline: Number.isFinite(deadline) ? deadline : 0,
      provisional: parsed.provisional === true,
      token: typeof parsed.token === "string" ? parsed.token : "",
    };
  } catch {
    return { deadline: 0, provisional: false, token: "" };
  }
}

function writeState(state: CooldownState): void {
  cache.set(CACHE_KEY, JSON.stringify(state));
}

function readDeadline(): number {
  return readState().deadline;
}

function secondsUntil(deadline: number): number {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

/** Remaining seconds on the cross-command public RSS cooldown (`0` when clear). */
export function getRssCooldownSecondsRemaining(): number {
  return secondsUntil(readDeadline());
}

/** Starts a confirmed cross-command public RSS cooldown (never shortens an existing deadline). */
export function startRssCooldown(seconds: number): number {
  const deadline = Math.max(readDeadline(), Date.now() + seconds * 1000);
  writeState({ deadline, provisional: false, token: "" });
  return deadline;
}

/**
 * Reserves the shared public RSS request slot before firing a network call.
 * Returns an owner token, or `null` if another command holds the slot or is cooling down.
 */
export function reserveRssRequestSlot(): string | null {
  if (secondsUntil(readDeadline()) > 0) {
    return null;
  }
  const token = `${Date.now()}-${reservationCounter++}`;
  writeState({ deadline: Date.now() + RESERVATION_MS, provisional: true, token });
  return token;
}

/** Releases a provisional RSS reservation owned by `token` without disturbing confirmed cooldowns. */
export function releaseRssReservation(token: string): boolean {
  const state = readState();
  if (state.provisional && state.token === token) {
    writeState({ deadline: 0, provisional: false, token: "" });
    return true;
  }
  return false;
}

/**
 * Settles a public RSS reservation once a response arrives: promotes spent/unknown budget
 * to a confirmed cooldown, or releases the provisional hold when budget remains.
 */
export function settleRssAfterRequest(token: string, rateLimit?: RateLimit): number {
  const spent = !rateLimit || rateLimit.remaining === undefined || rateLimit.remaining < 1;
  if (!spent) {
    releaseRssReservation(token);
    return readDeadline();
  }
  const reset = rateLimit?.reset ?? RESERVATION_MS / 1000;
  const state = readState();
  const existingDeadline = state.provisional && state.token === token ? 0 : state.deadline;
  const deadline = Math.max(existingDeadline, Date.now() + reset * 1000);
  writeState({ deadline, provisional: false, token: "" });
  return deadline;
}

export default function useRateLimitCooldown() {
  const [secondsRemaining, setSecondsRemaining] = useState(() => secondsUntil(readDeadline()));

  // Poll the shared cache every second. This ticks the countdown down AND detects a
  // deadline written by ANOTHER command's process (which has no in-process signal to
  // this instance). Always polling — not only while cooling down — is what closes the
  // gap where a second, already-open command never learns a cooldown started.
  useEffect(() => {
    const tick = () => setSecondsRemaining(secondsUntil(readDeadline()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  // `isCoolingDown` is the POLLED value — correct for display, but up to ~1s stale
  // relative to another command's write. Do NOT gate an actual request on it; use
  // `reserveRequestSlot` for that.
  const isCoolingDown = secondsRemaining > 0;

  const startCooldown = useCallback((seconds: number) => {
    const deadline = startRssCooldown(seconds);
    setSecondsRemaining(secondsUntil(deadline));
  }, []);

  const reserveRequestSlot = useCallback((): string | null => {
    const token = reserveRssRequestSlot();
    if (token !== null) {
      setSecondsRemaining(secondsUntil(readDeadline()));
    }
    return token;
  }, []);

  const releaseReservation = useCallback((token: string) => {
    if (releaseRssReservation(token)) {
      setSecondsRemaining(0);
    }
  }, []);

  const settleAfterRequest = useCallback((token: string, rateLimit?: RateLimit) => {
    const deadline = settleRssAfterRequest(token, rateLimit);
    setSecondsRemaining(secondsUntil(deadline));
  }, []);

  return { secondsRemaining, startCooldown, settleAfterRequest, releaseReservation, reserveRequestSlot, isCoolingDown };
}
