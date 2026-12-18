import { Club, Match, MatchEvent, MatchSide, MatchState, Player, PositionGroup, Season, Standing } from "../types";
import { toClub } from "../lib/clubs";
import {
  fetchRoster,
  fetchScoreboard,
  fetchStandings,
  fetchTeams,
  RawAthlete,
  RawCompetitor,
  RawDetail,
  RawEvent,
  RawStandingEntry,
  RawStatus,
} from "./espn";

export { EspnError } from "./espn";

// ---- Matches ----

const toState = (status: RawStatus): MatchState => {
  const name = status.type.name;
  if (name.includes("POSTPONED") || name.includes("DELAYED") || name.includes("SUSPENDED")) return "postponed";
  if (name.includes("CANCELED") || name.includes("ABANDONED") || name.includes("FORFEIT")) return "canceled";
  if (status.type.state === "in") return "live";
  if (status.type.state === "post") return "finished";

  return "scheduled";
};

const toClock = (status: RawStatus, state: MatchState) => {
  if (status.type.name === "STATUS_HALFTIME") return "HT";
  if (state === "live") return status.displayClock ?? "Live";
  if (state === "finished") return status.type.shortDetail ?? "FT";

  return "";
};

const toScore = (score: RawCompetitor["score"]) => {
  const value = score && typeof score === "object" ? (score.value ?? score.displayValue) : score;
  const number = Number(value);

  return value === undefined || value === "" || Number.isNaN(number) ? undefined : number;
};

const toSide = (competitor: RawCompetitor, state: MatchState): MatchSide => ({
  club: toClub(competitor.team),
  // ESPN gives scheduled matches a score of 0–0; only matches that started have one.
  score: state === "live" || state === "finished" ? (toScore(competitor.score) ?? 0) : undefined,
  form: competitor.form || undefined,
  winner: competitor.winner === true,
});

const toMatchEvent = (detail: RawDetail): MatchEvent | undefined => {
  const kind: MatchEvent["kind"] | undefined = detail.shootout
    ? undefined
    : detail.ownGoal
      ? "own-goal"
      : detail.scoringPlay && detail.penaltyKick
        ? "penalty"
        : detail.scoringPlay
          ? "goal"
          : detail.redCard
            ? "red"
            : detail.yellowCard
              ? "yellow"
              : undefined;

  if (!kind || !detail.team) return undefined;

  return {
    kind,
    minute: detail.clock?.displayValue ?? "",
    clubId: detail.team.id,
    player: detail.athletesInvolved?.[0]?.displayName,
  };
};

const toMatch = (event: RawEvent): Match | undefined => {
  const competition = event.competitions?.[0];
  const home = competition?.competitors?.find((c) => c.homeAway === "home");
  const away = competition?.competitors?.find((c) => c.homeAway === "away");
  if (!competition || !home || !away) return undefined;

  const status = competition.status ?? event.status;
  const state = toState(status);

  return {
    id: event.id,
    kickoff: new Date(event.date),
    hasKickoffTime: event.timeValid !== false,
    state,
    clock: toClock(status, state),
    home: toSide(home, state),
    away: toSide(away, state),
    venue: competition.venue?.fullName,
    city: competition.venue?.address?.city,
    events: (competition.details ?? []).map(toMatchEvent).filter((e): e is MatchEvent => e !== undefined),
    url:
      event.links?.find((link) => link.rel.includes("summary"))?.href ??
      `https://www.espn.com/soccer/match/_/gameId/${event.id}`,
  };
};

const byKickoff = (a: Match, b: Match) => a.kickoff.getTime() - b.kickoff.getTime();

/** The season being played, or the last one between seasons. */
export const getCurrentSeason = async (): Promise<Season> => {
  const scoreboard = await fetchScoreboard();
  const season = scoreboard.leagues?.[0]?.season;
  if (season) return { year: season.year, name: seasonName(season.year) };

  // Without a league in the answer, fall back on ESPN's calendar, whose seasons start on 1 July.
  const now = new Date();
  const year = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;

  return { year, name: seasonName(year) };
};

/** Such as "2026–27". ESPN names a season after the year it starts in. */
export const seasonName = (year: number) => `${year}–${String(year + 1).slice(-2)}`;

/**
 * Every match of a season, in kick-off order. A season spans two calendar years, and ESPN lists matches by calendar
 * year, so this asks for both and keeps the season's own.
 */
export const getSeasonMatches = async (year: number): Promise<Match[]> => {
  const boards = await Promise.all([fetchScoreboard(String(year)), fetchScoreboard(String(year + 1))]);
  const seen = new Set<string>();
  const matches: Match[] = [];

  for (const event of boards.flatMap((board) => board.events ?? [])) {
    if (event.season && event.season.year !== year) continue;
    if (seen.has(event.id)) continue;
    seen.add(event.id);

    const match = toMatch(event);
    if (match) matches.push(match);
  }

  return matches.sort(byKickoff);
};

export const getCurrentSeasonMatches = async () => getSeasonMatches((await getCurrentSeason()).year);

// ---- Standings ----

const stat = (entry: RawStandingEntry, name: string) => {
  const found = entry.stats.find((s) => s.name === name);
  const value = found?.value ?? Number(found?.displayValue);

  return Number.isFinite(value) ? Number(value) : 0;
};

const toStanding = (entry: RawStandingEntry): Standing => ({
  rank: stat(entry, "rank"),
  club: toClub(entry.team),
  played: stat(entry, "gamesPlayed"),
  won: stat(entry, "wins"),
  drawn: stat(entry, "ties"),
  lost: stat(entry, "losses"),
  goalsFor: stat(entry, "pointsFor"),
  goalsAgainst: stat(entry, "pointsAgainst"),
  goalDifference: stat(entry, "pointDifferential"),
  points: stat(entry, "points"),
  deductions: Math.abs(stat(entry, "deductions")),
  zone:
    entry.note?.description && entry.note.color
      ? { label: entry.note.description, color: entry.note.color }
      : undefined,
});

export type StandingsResult = { season: Season; table: Standing[]; seasons: Season[] };

/** The table of a season, the current one without a year, and the seasons ESPN has tables for, newest first. */
export const getStandings = async (year?: number): Promise<StandingsResult> => {
  const data = await fetchStandings(year);
  const standings = data.children?.[0]?.standings;
  const seasonYear = year ?? standings?.season ?? (await getCurrentSeason()).year;

  return {
    season: { year: seasonYear, name: seasonName(seasonYear) },
    table: (standings?.entries ?? []).map(toStanding).sort((a, b) => a.rank - b.rank),
    seasons: (data.seasons ?? [])
      .map((s) => ({ year: s.year, name: seasonName(s.year) }))
      .sort((a, b) => b.year - a.year),
  };
};

// ---- Clubs and squads ----

export const getClubs = async (): Promise<Club[]> => {
  const data = await fetchTeams();
  const teams = data.sports?.[0]?.leagues?.[0]?.teams ?? [];

  return teams.map(({ team }) => toClub(team)).sort((a, b) => a.name.localeCompare(b.name, "tr"));
};

const POSITION_GROUPS: Record<string, PositionGroup> = {
  G: "Goalkeepers",
  D: "Defenders",
  M: "Midfielders",
  F: "Forwards",
};

const toPlayer = (athlete: RawAthlete): Player => {
  const abbreviation = athlete.position?.abbreviation?.charAt(0).toUpperCase() ?? "";

  return {
    id: athlete.id,
    name: athlete.displayName,
    jersey: athlete.jersey,
    position: athlete.position?.displayName ?? "Unknown",
    positionGroup: POSITION_GROUPS[abbreviation] ?? "Others",
    age: athlete.age,
    nationality: athlete.citizenship,
    flag: athlete.flag?.href,
    height: athlete.displayHeight,
    injured: (athlete.injuries?.length ?? 0) > 0,
    url:
      athlete.links?.find((link) => link.rel.includes("playercard"))?.href ??
      `https://www.espn.com/soccer/player/_/id/${athlete.id}`,
  };
};

export const getSquad = async (clubId: string): Promise<Player[]> => {
  const data = await fetchRoster(clubId);

  // Players without a number, or with one ESPN writes as "-", go last.
  const number = (p: Player) => (p.jersey && /^\d+$/.test(p.jersey) ? Number(p.jersey) : Infinity);

  return (data.athletes ?? [])
    .map(toPlayer)
    .sort((a, b) => number(a) - number(b) || a.name.localeCompare(b.name, "tr"));
};
