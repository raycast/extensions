import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useEffect } from "react";
import { Fixture } from "../types";
import { getKickoffDate, isFinished, LIVE_WINDOW_HOURS } from ".";

// The value of the Favorite Club preference that follows no club.
export const ANY_CLUB = "all";

/**
 * Options for a widget's `useCachedPromise`. Widgets can't show the hook's default failure toast while they load, so
 * they report the error in their empty state instead.
 */
export const widgetPromiseOptions = { onError: () => undefined };

const HOUR_MS = 60 * 60 * 1000;
const LIVE_REFRESH_MS = 60 * 1000;
// setTimeout fires at once for delays past about 24.8 days, so only wait for kick-offs this close.
const KICKOFF_WAIT_MS = 24 * HOUR_MS;

/**
 * While a widget's card is visible, reloads it when the next of these matches kicks off, then every minute while one
 * is in play. Raycast keeps a visible widget running, so the timers last until the card is hidden.
 */
export const useMatchRefresh = (matches: Fixture[], revalidate: () => void) => {
  const key = matches.map((m) => `${m.matchId}:${m.period}`).join();

  useEffect(() => {
    const now = Date.now();
    const kickoffs = matches
      .filter((m) => !isFinished(m))
      .map((m) => getKickoffDate(m.kickoff, m.kickoffTimezone).getTime());

    const inPlay = kickoffs.some(
      (k) => k <= now && now - k < LIVE_WINDOW_HOURS * HOUR_MS,
    );
    if (inPlay) {
      const interval = setInterval(revalidate, LIVE_REFRESH_MS);
      return () => clearInterval(interval);
    }

    const next = Math.min(...kickoffs.filter((k) => k > now));
    if (!Number.isFinite(next) || next - now > KICKOFF_WAIT_MS) return;

    let interval: NodeJS.Timeout | undefined;
    const timeout = setTimeout(() => {
      revalidate();
      // The feed often still says PreMatch at kick-off, which leaves the key unchanged and this effect in place, so
      // start polling here instead of waiting for the response to change it.
      interval = setInterval(revalidate, LIVE_REFRESH_MS);
    }, next - now);

    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [key]);
};

export const RefreshAction = (props: { onRefresh: () => void }) => (
  <Action
    title="Refresh"
    icon={Icon.ArrowClockwise}
    onAction={props.onRefresh}
  />
);

// Widgets can't push views, so they open one of the extension's commands instead.
export const OpenCommandAction = (props: {
  title: string;
  icon: Icon;
  command: string;
}) => (
  <Action
    title={props.title}
    icon={props.icon}
    onAction={() =>
      launchCommand({ name: props.command, type: LaunchType.UserInitiated })
    }
  />
);
