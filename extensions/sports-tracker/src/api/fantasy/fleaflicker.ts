import { getJson } from "../../lib/http";
import { FantasyLeagueConfig } from "../../lib/storage";
import { DiscoveredLeague, FantasyMatchup, FantasySnapshot, FantasyTeam } from "./types";

const API = "https://www.fleaflicker.com/api";

export const FLEAFLICKER_SPORTS = [
  { value: "NFL", title: "Football" },
  { value: "NBA", title: "Basketball" },
  { value: "MLB", title: "Baseball" },
  { value: "NHL", title: "Hockey" },
];

interface Num {
  value?: number;
  formatted?: string;
}
interface RawTeam {
  id: number;
  name: string;
  logoUrl?: string;
  recordOverall?: { wins?: number; losses?: number; ties?: number; rank?: number };
  pointsFor?: Num;
  pointsAgainst?: Num;
  owners?: { displayName?: string }[];
}
interface RawGame {
  id: string;
  away: RawTeam;
  home: RawTeam;
  awayScore?: { score?: Num; projected?: Num };
  homeScore?: { score?: Num; projected?: Num };
}

export async function discoverFleaflickerLeagues(email: string, sport: string): Promise<DiscoveredLeague[]> {
  const data = await getJson<{ leagues?: { id: number; name: string; ownedTeam?: { id: number } }[] }>(
    `${API}/FetchUserLeagues?sport=${sport}&email=${encodeURIComponent(email.trim())}`,
  );
  return (data.leagues ?? []).map((l) => ({
    leagueId: String(l.id),
    name: l.name,
    sport,
    season: String(new Date().getFullYear()),
    myTeamId: l.ownedTeam ? String(l.ownedTeam.id) : undefined,
  }));
}

export async function fetchFleaflickerLeagueName(sport: string, leagueId: string): Promise<string> {
  const data = await getJson<{ league?: { name?: string }; message?: string }>(
    `${API}/FetchLeagueStandings?sport=${sport}&league_id=${leagueId}`,
  );
  if (!data.league) throw new Error(data.message ?? `Fleaflicker league ${leagueId} not found`);
  return data.league.name ?? `Fleaflicker League ${leagueId}`;
}

export async function fetchFleaflickerSnapshot(cfg: FantasyLeagueConfig): Promise<FantasySnapshot> {
  const q = `sport=${cfg.sport}&league_id=${cfg.leagueId}`;
  const [standings, board] = await Promise.all([
    getJson<{ league?: { name?: string }; divisions?: { teams: RawTeam[] }[] }>(`${API}/FetchLeagueStandings?${q}`),
    getJson<{
      schedulePeriod?: { value?: number; containsNow?: boolean; low?: { isNow?: boolean } };
      games?: RawGame[];
    }>(`${API}/FetchLeagueScoreboard?${q}`),
  ]);

  const teams: FantasyTeam[] = (standings.divisions ?? []).flatMap((d) =>
    d.teams.map((t) => ({
      id: String(t.id),
      name: t.name,
      owner: t.owners?.[0]?.displayName,
      avatar: t.logoUrl,
      wins: t.recordOverall?.wins ?? 0,
      losses: t.recordOverall?.losses ?? 0,
      ties: t.recordOverall?.ties ?? 0,
      pointsFor: t.pointsFor?.value ?? 0,
      pointsAgainst: t.pointsAgainst?.value,
      rank: (standings.divisions?.length ?? 0) === 1 ? t.recordOverall?.rank : undefined,
    })),
  );

  const matchups: FantasyMatchup[] = (board.games ?? []).map((g) => ({
    id: g.id,
    sides: [
      { teamId: String(g.away.id), score: g.awayScore?.score?.value ?? 0, projected: g.awayScore?.projected?.value },
      { teamId: String(g.home.id), score: g.homeScore?.score?.value ?? 0, projected: g.homeScore?.projected?.value },
    ],
  }));

  return {
    leagueName: standings.league?.name ?? cfg.name,
    // Only a season in progress has a scoring period that contains today.
    inSeason: !!(board.schedulePeriod?.containsNow || board.schedulePeriod?.low?.isNow),
    week: board.schedulePeriod?.value,
    teams,
    matchups,
    url: `https://www.fleaflicker.com/${cfg.sport.toLowerCase()}/leagues/${cfg.leagueId}`,
  };
}
