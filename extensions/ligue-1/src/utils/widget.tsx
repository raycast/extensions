import { Action, Icon, launchCommand, LaunchType } from "@raycast/api";
import { useEffect, useState } from "react";
import { getMatches, getUpcomingGameWeeks } from "../api";
import { Match } from "../types";
import { clubNumber, isFinished } from ".";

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

export const getKickoffDate = (match: Match): Date | undefined =>
  match.dateTimeUnknown || !match.date ? undefined : new Date(match.date);

export const isLive = (match: Match) => match.isLive;

export const playsIn = (match: Match, club: string) =>
  club === ANY_CLUB ||
  clubNumber(match.home.clubId) === club ||
  clubNumber(match.away.clubId) === club;

// Matches in play first, then those to come in kick-off order: narrow cards leave the last ones out.
export const byImportance = (matches: Match[]) => {
  const rank = (m: Match) => (isLive(m) ? 0 : isFinished(m) ? 2 : 1);

  return [...matches].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
};

// The next match of the club, or of the league with ANY_CLUB: one in play first, then the next to kick off. A club
// can finish its game week while others still play theirs, so its own next match is looked for in the next game week
// then, apart from the week the league-wide widgets show.
export const getNextMatch = async (club: string): Promise<Match | null> => {
  const { season, current, next } = await getUpcomingGameWeeks();
  const find = (matches: Match[]) =>
    byImportance(matches)
      .filter((m) => playsIn(m, club))
      .find((m) => !isFinished(m));

  const found = find(await getMatches(season, current));
  if (found || next === undefined) return found ?? null;

  return find(await getMatches(season, next)) ?? null;
};

// Such as "PSG 2–1 OM"; a match just kicked off may have no score yet.
export const formatScore = ({ home, away }: Match) =>
  `${home.clubIdentity.trigram} ${home.score ?? 0}–${away.score ?? 0} ${away.clubIdentity.trigram}`;

// The feed gives no minute, so a match in play is at half-time or simply live.
export const getLiveStatus = (match: Match, { short = false } = {}) => {
  if (match.period === "halfTime") return short ? "HT" : "Half-time";

  return "Live";
};

/**
 * While a widget's card is visible, reloads it when the next of these matches kicks off, then every minute while one
 * is in play. Raycast keeps a visible widget running, so the timers last until the card is hidden.
 */
export const useMatchRefresh = (matches: Match[], revalidate: () => void) => {
  // The kick-off time is part of the key, so a time set or moved later re-arms the timers.
  const key = matches
    .map((m) => `${m.matchId}:${m.period}:${m.dateTimeUnknown ? "" : m.date}`)
    .join();
  // Bumped to wake the effect, and the widget using the hook, when a far-off kick-off comes within KICKOFF_WAIT_MS.
  const [wakeUp, setWakeUp] = useState(0);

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
      // The feed may still say preMatch at kick-off, which leaves the key unchanged and this effect in place, so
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
