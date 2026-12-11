import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useEffect } from "react";
import { getFixtures } from "../api";
import { Matchday } from "../types/firebase";
import {
  BUNDESLIGA,
  getKickoffDate,
  isFinished,
  isLive,
  LIVE_WINDOW_HOURS,
  TOTAL_MATCHDAYS,
} from ".";

// The value of the club preferences that follows no club.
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
 * The next match of the club, or of the league with ANY_CLUB: one in play first, then the next to kick off. Looks at
 * the current matchday, then the one after it when the current one has nothing left for the club.
 */
export const getNextMatch = async (club: string): Promise<Matchday | null> => {
  const current = await getFixtures(BUNDESLIGA);
  const pick = (matches: Matchday[]) => {
    const mine = matches.filter(
      (m) =>
        club === ANY_CLUB ||
        m.teams.home.dflDatalibraryClubId === club ||
        m.teams.away.dflDatalibraryClubId === club,
    );

    return mine.find(isLive) ?? mine.find((m) => !isFinished(m));
  };

  const match = pick(current);
  const matchday = current[0]?.matchday;
  if (match || !matchday || matchday >= TOTAL_MATCHDAYS) return match ?? null;

  return pick(await getFixtures(BUNDESLIGA, matchday + 1)) ?? null;
};

// What a match in play is at: half-time, the minute, or, before the feed gives a minute, that it has started.
export const getLiveStatus = (match: Matchday, { short = false } = {}) => {
  if (match.matchStatus === "HALF") return short ? "HT" : "Half-time";
  if (match.minuteOfPlay?.minute) return `${match.minuteOfPlay.minute}'`;

  return short ? "Live" : "Kick-off";
};

/**
 * While a widget's card is visible, reloads it when the next of these matches kicks off, then every minute while one
 * is in play. Raycast keeps a visible widget running, so the timers last until the card is hidden.
 */
export const useMatchRefresh = (
  matches: Matchday[],
  revalidate: () => void,
) => {
  // The kick-off time is part of the key, so a time set or moved later re-arms the timers.
  const key = matches
    .map((m) => `${m.matchId}:${m.matchStatus}:${m.plannedKickOff ?? ""}`)
    .join();

  useEffect(() => {
    const now = Date.now();
    const kickoffs = matches
      .filter((m) => !isFinished(m))
      .map((m) => getKickoffDate(m)?.getTime())
      .filter((k): k is number => k !== undefined);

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
      // The feed often still says PRE_MATCH at kick-off, which leaves the key unchanged and this effect in place, so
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
