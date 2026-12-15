import { useEffect, useState } from "react";
import { Match } from "../types";
import { isLive, isPending } from "./match";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const LIVE_REFRESH_MS = MINUTE_MS;
// A match that kicked off this long ago may still be in play, whatever the feed last said.
const LIVE_WINDOW_MS = 3 * HOUR_MS;
// Kick-offs closer than this get a timer of their own.
const KICKOFF_WAIT_MS = 24 * HOUR_MS;
// setTimeout fires at once past about 24.8 days, so longer waits are split into steps no longer than this.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/**
 * While a view or a widget's card is visible, reloads its data at the next kick-off among these matches, then every
 * minute while one is in play. Raycast keeps a visible widget running, so the timers last until the card is hidden;
 * a hidden card refreshes at the interval in the manifest instead.
 */
export const useMatchRefresh = (matches: Match[], revalidate: () => void) => {
  // The key holds what the timers depend on, so a kick-off moved, or a match that went live, re-arms them.
  const key = matches
    .filter(isPending)
    .map((m) => `${m.id}:${m.state}:${m.kickoff.getTime()}`)
    .join();
  // Bumped to run the effect again at a moment the key doesn't mark: a kick-off, the end of a match's live window, or a
  // far-off kick-off coming within KICKOFF_WAIT_MS.
  const [wakeUp, setWakeUp] = useState(0);

  useEffect(() => {
    const now = Date.now();
    const pending = matches.filter(isPending);
    const wake = (delay: number) => setTimeout(() => setWakeUp((n) => n + 1), Math.min(delay, MAX_TIMEOUT_MS));

    // A kick-off still to be confirmed is a placeholder, not a time to act on.
    const kickoffs = pending.filter((m) => m.hasKickoffTime).map((m) => m.kickoff.getTime());
    const started = kickoffs.filter((k) => k <= now && now - k < LIVE_WINDOW_MS);

    if (pending.some(isLive) || started.length > 0) {
      // The feed can still say "scheduled" after kick-off, which leaves the key as it is, so poll until the match is
      // over or its window has passed, whichever the feed shows first.
      const interval = setInterval(revalidate, LIVE_REFRESH_MS);
      const windowEnd = started.length > 0 ? wake(Math.max(...started) + LIVE_WINDOW_MS - now) : undefined;

      return () => {
        clearInterval(interval);
        clearTimeout(windowEnd);
      };
    }

    const next = Math.min(...kickoffs.filter((k) => k > now));
    if (!Number.isFinite(next)) return;

    if (next - now > KICKOFF_WAIT_MS) {
      const timeout = wake(next - now - KICKOFF_WAIT_MS);
      return () => clearTimeout(timeout);
    }

    const timeout = setTimeout(() => {
      revalidate();
      setWakeUp((n) => n + 1);
    }, next - now);

    return () => clearTimeout(timeout);
  }, [key, wakeUp]);
};
