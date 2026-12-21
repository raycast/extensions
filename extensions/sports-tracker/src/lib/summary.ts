import { fetchScoreboard, fetchTeamDetail, Game, TeamDetail } from "../api/espn";
import { fetchSnapshot, FantasySnapshot, formatPoints, myMatchup, resolveMatchup, ResolvedSide } from "../api/fantasy";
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

/**
 * ESPN's team endpoint moves on to the following game once one tips off, so live games come from the scoreboard.
 * If the scoreboard fails, teams still show their next game.
 */
async function fetchLiveGames(league: LeagueDef): Promise<Game[]> {
  try {
    return (await fetchScoreboard(league)).filter((g) => g.state === "in");
  } catch {
    return [];
  }
}

export async function loadTeamRows(teams?: FollowedTeam[]): Promise<TeamRow[]> {
  const followed = teams ?? (await getFollowedTeams());
  const liveByLeague = new Map<string, Promise<Game[]>>();
  for (const key of new Set(followed.map((t) => t.leagueKey))) {
    const league = leagueByKey(key);
    if (league) liveByLeague.set(key, fetchLiveGames(league));
  }
  return Promise.all(
    followed.map(async (team): Promise<TeamRow> => {
      const league = leagueByKey(team.leagueKey);
      if (!league) return { team, error: "Unknown league" };
      try {
        const [detail, live] = await Promise.all([
          fetchTeamDetail(league, team.teamId),
          liveByLeague.get(team.leagueKey) ?? [],
        ]);
        const current = live.find((g) => g.home.team.id === team.teamId || g.away.team.id === team.teamId);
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
        const m = myMatchup(snap, league.myTeamId);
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
