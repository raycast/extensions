import { fetchTeamDetail, TeamDetail } from "../api/espn";
import { fetchSnapshot, FantasySnapshot, formatPoints, myMatchup, resolveMatchup, ResolvedSide } from "../api/fantasy";
import { leagueByKey } from "./leagues";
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

export async function loadTeamRows(): Promise<TeamRow[]> {
  const followed = await getFollowedTeams();
  return Promise.all(
    followed.map(async (team): Promise<TeamRow> => {
      const league = leagueByKey(team.leagueKey);
      if (!league) return { team, error: "Unknown league" };
      try {
        return { team, detail: await fetchTeamDetail(league, team.teamId) };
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
