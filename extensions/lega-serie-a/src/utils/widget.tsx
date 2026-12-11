import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useEffect, useState } from "react";
import { getCurrentSeasonId, getMatches, getUpcomingMatchdays } from "../api";
import { FormValue, Match, Standing } from "../types";
import { matchClock } from ".";

// The value of the club preferences that follows no club.
export const ANY_CLUB = "all";

/**
 * Options for a widget's `useCachedPromise`. Widgets can't show the hook's default failure toast while they load, so
 * they report the error on the card instead.
 */
export const widgetPromiseOptions = { onError: () => undefined };

const HOUR_MS = 60 * 60 * 1000;
const LIVE_REFRESH_MS = 60 * 1000;
// A match that kicked off this long ago may still be in progress.
const LIVE_WINDOW_HOURS = 3;
// Kick-offs closer than this get a timer of their own; Next Match counts down to them.
const KICKOFF_WAIT_MS = 24 * HOUR_MS;
// setTimeout fires at once for delays past about 24.8 days, so longer waits are split into steps of at most this.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

// Team ids stay the same from season to season; the club preferences keep the token at their end.
export const clubKey = (teamId: string) => teamId.split("::").pop() ?? teamId;

export const getKickoffDate = (match: Match): Date | undefined =>
  match.isUnknownKickOffTime ? undefined : new Date(match.matchDateUtc);

export const isLive = (match: Match) => match.status === "LIVE";

// Still to be played or being played; postponed, canceled and abandoned matches are not.
export const isPending = (match: Match) =>
  match.status === "UPCOMING" || match.status === "LIVE";

export const playsIn = (match: Match, club: string) =>
  club === ANY_CLUB ||
  clubKey(match.home.teamId) === club ||
  clubKey(match.away.teamId) === club;

// Matches in play first, then those to come in kick-off order: narrow cards leave the last ones out.
export const byImportance = (matches: Match[]) => {
  const rank = (m: Match) => (isLive(m) ? 0 : isPending(m) ? 1 : 2);

  return [...matches].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      new Date(a.matchDateUtc).getTime() - new Date(b.matchDateUtc).getTime(),
  );
};

// The next match of the club, or of the league with ANY_CLUB: one in play first, then the next to kick off. A club
// can finish its matchday while others still play theirs, so its own next match is looked for in the next matchday
// then, apart from the matchday the league-wide widgets show.
export const getNextMatch = async (club: string): Promise<Match | null> => {
  const seasonId = await getCurrentSeasonId();
  const { current, next } = await getUpcomingMatchdays(seasonId);
  const find = (matches: Match[]) =>
    byImportance(matches)
      .filter((m) => playsIn(m, club))
      .find(isPending);

  const found = current
    ? find(await getMatches(seasonId, current.matchSetId))
    : undefined;
  if (found || !next) return found ?? null;

  return find(await getMatches(seasonId, next.matchSetId)) ?? null;
};

// Such as "INT 2–1 MIL"; a match just kicked off may have no score yet.
export const formatScore = (match: Match) =>
  `${match.home.acronymName} ${match.providerHomeScore ?? 0}–${match.providerAwayScore ?? 0} ${match.away.acronymName}`;

// The minute in play, or half-time.
export const getLiveStatus = (match: Match, { short = false } = {}) => {
  if (match.phase === "HALF_TIME") return short ? "HT" : "Half-time";

  return Number(match.time) > 0 ? matchClock(match) : "Live";
};

/**
 * While a widget's card is visible, reloads it when the next of these matches kicks off, then every minute while one
 * is in play. Raycast keeps a visible widget running, so the timers last until the card is hidden.
 */
export const useMatchRefresh = (matches: Match[], revalidate: () => void) => {
  // The kick-off time is part of the key, so a time set or moved later re-arms the timers.
  const key = matches
    .map(
      (m) =>
        `${m.matchId}:${m.status}:${m.phase}:${m.isUnknownKickOffTime ? "" : m.matchDateUtc}`,
    )
    .join();
  // Bumped to wake the effect, and the widget using the hook, when a far-off kick-off comes within KICKOFF_WAIT_MS.
  const [wakeUp, setWakeUp] = useState(0);

  useEffect(() => {
    const now = Date.now();
    const kickoffs = matches
      .filter(isPending)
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
    if (!Number.isFinite(next)) return;

    // Too far off for a kick-off timer: check again once it's within reach, re-rendering the widget so it can switch
    // to its countdown. A card stays visible for as long as Root Search is open, and the manifest interval only runs
    // while it's hidden.
    if (next - now > KICKOFF_WAIT_MS) {
      const timeout = setTimeout(
        () => setWakeUp((n) => n + 1),
        Math.min(next - now - KICKOFF_WAIT_MS, MAX_TIMEOUT_MS),
      );
      return () => clearTimeout(timeout);
    }

    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      revalidate();
      // The feed may still say UPCOMING at kick-off, which leaves the key unchanged and this effect in place, so
      // start polling here instead of waiting for the response to change it.
      interval = setInterval(revalidate, LIVE_REFRESH_MS);
    }, next - now);

    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
    };
  }, [key, wakeUp]);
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

// A numeric value from a club's standing, such as "points" or "matches-played".
export const statNumber = (standing: Standing, statsId: string) => {
  const value = standing.stats.find((s) => s.statsId === statsId)?.statsValue;

  return typeof value === "number" ? value : Number(value ?? 0);
};

export const statForm = (standing: Standing): FormValue[] => {
  const value = standing.stats.find((s) => s.statsId === "form")?.statsValue;

  return Array.isArray(value) ? value : [];
};
