import { getJson } from "../../lib/http";
import { FantasyLeagueConfig } from "../../lib/storage";
import { DiscoveredLeague, FantasyMatchup, FantasySnapshot, FantasyTeam, MatchupPlayers, PlayerScore } from "./types";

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
      schedulePeriod?: { ordinal?: number; value?: number; containsNow?: boolean; low?: { isNow?: boolean } };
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
    // `value` is a day number in daily sports; `ordinal` is always the matchup week.
    week: board.schedulePeriod?.ordinal ?? board.schedulePeriod?.value,
    teams,
    matchups,
    url: `https://www.fleaflicker.com/${cfg.sport.toLowerCase()}/leagues/${cfg.leagueId}`,
  };
}

interface RawLineupPlayer {
  proPlayer?: { id: number; nameFull: string; position?: string; proTeamAbbreviation?: string };
  viewingActualPoints?: Num;
}

interface RawBoxscore {
  game?: { away: RawTeam; home: RawTeam };
  scoringPeriod?: { ordinal?: number };
  eligiblePeriods?: { ordinal: number; duration?: string; startEpochMilli?: string }[];
  lineups?: {
    group?: string;
    slots?: { position?: { label?: string }; away?: RawLineupPlayer; home?: RawLineupPlayer }[];
  }[];
}

function boxscorePlayers(box: RawBoxscore, side: "away" | "home"): PlayerScore[] {
  return (box.lineups ?? []).flatMap((group) =>
    (group.slots ?? []).flatMap((slot) => {
      const p = slot[side];
      if (!p?.proPlayer) return [];
      return {
        id: String(p.proPlayer.id),
        name: p.proPlayer.nameFull,
        slot: slot.position?.label,
        position: p.proPlayer.position,
        proTeam: p.proPlayer.proTeamAbbreviation,
        points: p.viewingActualPoints?.value,
        starter: group.group === "START",
      };
    }),
  );
}

/**
 * Adds up daily lineups, newest first. Only points scored while starting count towards a matchup, so players
 * who started on any day are listed as starters with those points.
 */
function sumDays(days: PlayerScore[][]): PlayerScore[] {
  const totals = new Map<string, PlayerScore>();
  for (const p of days.flat()) {
    const points = p.starter ? p.points : undefined;
    const seen = totals.get(p.id);
    if (!seen) totals.set(p.id, { ...p, points });
    else {
      if (points !== undefined) seen.points = (seen.points ?? 0) + points;
      if (p.starter && !seen.starter) Object.assign(seen, { starter: true, slot: p.slot });
    }
  }
  return [...totals.values()];
}

export async function fetchFleaflickerPlayers(
  cfg: FantasyLeagueConfig,
  matchup: FantasyMatchup,
): Promise<MatchupPlayers> {
  const url = `${API}/FetchLeagueBoxscore?sport=${cfg.sport}&league_id=${cfg.leagueId}&fantasy_game_id=${matchup.id}`;
  const box = await getJson<RawBoxscore>(url);
  if (!box.game) throw new Error("Fleaflicker didn't return a box score for this matchup.");
  const { away, home } = box.game;

  // Outside football a matchup spans several days, and each box score covers one of them.
  const otherDays = (box.eligiblePeriods ?? []).filter(
    (p) =>
      p.duration === "DAY" && p.ordinal !== box.scoringPeriod?.ordinal && Number(p.startEpochMilli ?? 0) <= Date.now(),
  );
  if (otherDays.length === 0) {
    return { [String(away.id)]: boxscorePlayers(box, "away"), [String(home.id)]: boxscorePlayers(box, "home") };
  }
  const others = await Promise.all(
    otherDays.reverse().map((p) => getJson<RawBoxscore>(`${url}&scoring_period=${p.ordinal}`)),
  );
  const days = [box, ...others];
  return {
    [String(away.id)]: sumDays(days.map((d) => boxscorePlayers(d, "away"))),
    [String(home.id)]: sumDays(days.map((d) => boxscorePlayers(d, "home"))),
  };
}
