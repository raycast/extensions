import { format, isSameDay, isSameMonth } from "date-fns";
import { Match, Round } from "../types";

/** The value of the club preferences that follows no club. */
export const ANY_CLUB = "all";

const HOUR_MS = 60 * 60 * 1000;
// Matches further apart than this aren't of the same round, whoever plays in them. A round can skip a day, as from
// Saturday to Monday, while the next weekend's round starts at least three days after the last one ends.
const ROUND_GAP_MS = 60 * HOUR_MS;
// A round that ended this recently stays the current one, so its results are still in sight the morning after.
const ROUND_AFTERGLOW_MS = 18 * HOUR_MS;

export const isLive = (match: Match) => match.state === "live";

/** Still to be played or being played; postponed and canceled matches are neither. */
export const isPending = (match: Match) => match.state === "scheduled" || match.state === "live";

export const hasStarted = (match: Match) => match.state === "live" || match.state === "finished";

export const playsIn = (match: Match, clubId: string) =>
  clubId === ANY_CLUB || match.home.club.id === clubId || match.away.club.id === clubId;

/**
 * Splits a season's matches, in kick-off order, into rounds. ESPN doesn't number rounds, so a round is a run of matches
 * no more than ROUND_GAP_MS apart in which no club plays twice: a weekend's games, or a midweek's that follow it.
 * A postponed match replayed on its own forms a round of its own, which is why rounds are named by their dates.
 */
export const groupIntoRounds = (matches: Match[]): Round[] => {
  const rounds: Round[] = [];
  let current: Match[] = [];
  let clubs = new Set<string>();

  const close = () => {
    if (current.length === 0) return;
    rounds.push({
      id: current[0].id,
      start: current[0].kickoff,
      end: current[current.length - 1].kickoff,
      matches: current,
    });
    current = [];
    clubs = new Set();
  };

  for (const match of matches) {
    const previous = current[current.length - 1];
    const tooFar = previous && match.kickoff.getTime() - previous.kickoff.getTime() > ROUND_GAP_MS;
    const playsAgain = clubs.has(match.home.club.id) || clubs.has(match.away.club.id);
    if (tooFar || playsAgain) close();

    current.push(match);
    clubs.add(match.home.club.id);
    clubs.add(match.away.club.id);
  }
  close();

  return rounds;
};

/**
 * The round to show now: the one being played or about to be, or the one just ended for a little while after.
 * Between seasons it's the last round.
 */
export const getCurrentRound = (rounds: Round[], now = new Date()): Round | undefined => {
  const index = rounds.findIndex((round) => round.matches.some(isPending));
  if (index === -1) return rounds[rounds.length - 1];

  const round = rounds[index];
  const previous = rounds[index - 1];
  const roundStarted = round.matches.some(hasStarted);
  if (!roundStarted && previous && now.getTime() - previous.end.getTime() < ROUND_AFTERGLOW_MS) return previous;

  return round;
};

/**
 * When the round getCurrentRound picks changes by the clock alone, with no new data: the moment the round just played
 * stops being kept in sight. Undefined when only new results can change it.
 */
export const getCurrentRoundExpiry = (rounds: Round[], now = new Date()): Date | undefined => {
  const current = getCurrentRound(rounds, now);
  if (!current || current.matches.some(isPending)) return undefined;

  const index = rounds.indexOf(current);
  if (index === rounds.length - 1) return undefined;

  return new Date(current.end.getTime() + ROUND_AFTERGLOW_MS);
};

/** Such as "12–15 Dec" or "30 Jan – 2 Feb". */
export const formatRoundDates = (round: Round) => {
  const { start, end } = round;
  if (isSameDay(start, end)) return format(start, "EEE d MMM");
  if (isSameMonth(start, end)) return `${format(start, "d")}–${format(end, "d MMM")}`;

  return `${format(start, "d MMM")} – ${format(end, "d MMM")}`;
};

/** Matches in play first, then those to come in kick-off order, then the rest: narrow cards leave the last ones out. */
export const byImportance = (matches: Match[]) => {
  const rank = (m: Match) => (isLive(m) ? 0 : isPending(m) ? 1 : 2);

  return [...matches].sort((a, b) => rank(a) - rank(b) || a.kickoff.getTime() - b.kickoff.getTime());
};

/** The match in play for the club, or the next one to kick off; with ANY_CLUB, the league's. */
export const getNextMatch = (matches: Match[], clubId: string) =>
  byImportance(matches.filter((m) => playsIn(m, clubId))).find(isPending);

/** The club's last finished matches, oldest first. */
export const getLastMatches = (matches: Match[], clubId: string, count: number) =>
  matches.filter((m) => m.state === "finished" && playsIn(m, clubId)).slice(-count);

export type Result = "W" | "D" | "L";

export const resultFor = (match: Match, clubId: string): Result | undefined => {
  if (match.state !== "finished" || match.home.score === undefined || match.away.score === undefined) return undefined;
  const isHome = match.home.club.id === clubId;
  const own = isHome ? match.home.score : match.away.score;
  const other = isHome ? match.away.score : match.home.score;

  return own > other ? "W" : own < other ? "L" : "D";
};

/** Such as "GS 2–1 FB"; a match just kicked off may not have a score yet. */
export const formatScore = (match: Match, { short = true } = {}) => {
  const name = (side: Match["home"]) => (short ? side.club.abbreviation : side.club.shortName);

  return `${name(match.home)} ${match.home.score ?? 0}–${match.away.score ?? 0} ${name(match.away)}`;
};

export const formatFixture = (match: Match, { short = false } = {}) =>
  short
    ? `${match.home.club.abbreviation} v ${match.away.club.abbreviation}`
    : `${match.home.club.shortName} vs ${match.away.club.shortName}`;

export const formatKickoff = (match: Match, pattern = "EEE d MMM, HH:mm") =>
  match.hasKickoffTime ? format(match.kickoff, pattern) : `${format(match.kickoff, "EEE d MMM")}, time TBC`;

/** "Postponed" and the like, for matches that won't be played as planned. */
export const stateLabel = (match: Match) =>
  match.state === "postponed" ? "Postponed" : match.state === "canceled" ? "Canceled" : undefined;

/**
 * Each club's points after each of its matches, from the season's finished matches. Three for a win and one for a
 * draw: the official table also carries deductions, which ESPN doesn't date, so the last point can differ from it.
 */
export const getPointsProgress = (matches: Match[]) => {
  const progress = new Map<string, { time: Date; points: number }[]>();

  for (const match of matches) {
    for (const side of [match.home, match.away]) {
      const result = resultFor(match, side.club.id);
      if (!result) continue;

      const history = progress.get(side.club.id) ?? [];
      const before = history[history.length - 1]?.points ?? 0;
      history.push({ time: match.kickoff, points: before + (result === "W" ? 3 : result === "D" ? 1 : 0) });
      progress.set(side.club.id, history);
    }
  }

  return progress;
};
