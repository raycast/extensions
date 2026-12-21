import { fetchScoreboard, fetchTeamDetail, Game, TeamDetail } from "../api/espn";
import {
  fetchSnapshot,
  FantasySnapshot,
  formatPoints,
  findMatchup,
  resolveMatchup,
  ResolvedSide,
} from "../api/fantasy";
import { leagueByKey, LeagueDef } from "./leagues";
import { FantasyLeagueConfig, FollowedTeam, getFantasyLeagues, getFollowedTeams } from "./storage";

export interface TeamRow {
  team: FollowedTeam;
  detail?: TeamDetail;
  error?: string;
}

export interface LeagueRow {
  league: FantasyLeagueConfig;
  snap?: FantasySnapshot;
  me?: ResolvedSide;
  opp?: ResolvedSide;
  /** "Me 98.4–87.2 Them", names shortened */
  line?: string;
  /** My score minus theirs */
  diff?: number;
  error?: string;
}

/** Measured from the start time, since ESPN doesn't report when a game ended. Leaves a final up for roughly three hours. */
const SHOW_FINAL_UNTIL_MS = 6 * 60 * 60 * 1000;
const isRecentFinal = (g: Game) => g.completed && Date.now() - g.date.getTime() < SHOW_FINAL_UNTIL_MS;

/** Live games, then followed teams, then games that just finished, upcoming games (soonest first) and older finals (newest first). */
export function sortScores(games: Game[], isMine: (g: Game) => boolean): Game[] {
  const rank = (g: Game) => {
    if (g.state === "in") return 0;
    if (isMine(g)) return 1;
    if (isRecentFinal(g)) return 2;
    return g.state === "pre" ? 3 : 4;
  };
  return [...games].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (a.state === "in") return Number(isMine(b)) - Number(isMine(a)) || a.date.getTime() - b.date.getTime();
    if (a.state === "post" && b.state === "post") return b.date.getTime() - a.date.getTime();
    return a.date.getTime() - b.date.getTime();
  });
}

/**
 * ESPN's team endpoint moves on to the following game once one starts, so live games and recent finals come from the
 * scoreboard, live first and then newest first. If the scoreboard fails, teams still show their next game.
 */
async function fetchCurrentGames(league: LeagueDef): Promise<Game[]> {
  try {
    return (await fetchScoreboard(league))
      .filter((g) => g.state === "in" || isRecentFinal(g))
      .sort((a, b) => Number(b.state === "in") - Number(a.state === "in") || b.date.getTime() - a.date.getTime());
  } catch {
    return [];
  }
}

export async function loadTeamRows(teams?: FollowedTeam[]): Promise<TeamRow[]> {
  const followed = teams ?? (await getFollowedTeams());
  const currentByLeague = new Map<string, Promise<Game[]>>();
  for (const key of new Set(followed.map((t) => t.leagueKey))) {
    const league = leagueByKey(key);
    if (league) currentByLeague.set(key, fetchCurrentGames(league));
  }
  return Promise.all(
    followed.map(async (team): Promise<TeamRow> => {
      const league = leagueByKey(team.leagueKey);
      if (!league) return { team, error: "Unknown league" };
      try {
        const [detail, games] = await Promise.all([
          fetchTeamDetail(league, team.teamId),
          currentByLeague.get(team.leagueKey) ?? [],
        ]);
        const current = games.find((g) => g.home.team.id === team.teamId || g.away.team.id === team.teamId);
        return { team, detail: current ? { ...detail, nextGame: current } : detail };
      } catch (e) {
        return { team, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
}

export function shortName(name: string | undefined, max = 14): string {
  if (!name) return "?";
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

/** With `inSeasonOnly`, leagues that are before their draft or past their season are left out. Leagues that fail to load stay, so errors are visible. */
export async function loadLeagueRows(inSeasonOnly = false): Promise<LeagueRow[]> {
  const leagues = await getFantasyLeagues();
  const rows = await Promise.all(
    leagues.map(async (league): Promise<LeagueRow> => {
      try {
        const snap = await fetchSnapshot(league);
        const m = findMatchup(snap, league.myTeamId);
        if (!m) return { league, snap };
        const [me, opp] = resolveMatchup(m, snap, league.myTeamId);
        if (!me || !opp) return { league, snap, me };
        return {
          league,
          snap,
          me,
          opp,
          line: `${shortName(me.team?.name)} ${formatPoints(me.score)}–${formatPoints(opp.score)} ${shortName(opp.team?.name)}`,
          diff: me.score - opp.score,
        };
      } catch (e) {
        return { league, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  return inSeasonOnly ? rows.filter((r) => !r.snap || r.snap.inSeason) : rows;
}
