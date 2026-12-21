import { FantasyLeagueConfig, FantasyProvider } from "../../lib/storage";
import { fetchNflWeek } from "../espn";
import { fetchEspnPlayers, fetchEspnSnapshot } from "./espn";
import { fetchFleaflickerPlayers, fetchFleaflickerSnapshot } from "./fleaflicker";
import { fetchSleeperPlayers, fetchSleeperSnapshot } from "./sleeper";
import { FantasyMatchup, FantasySnapshot, FantasyTeam, MatchupPlayers, PlayerScore } from "./types";
import { fetchYahooPlayers, fetchYahooSnapshot } from "./yahoo";

export * from "./types";

export const PROVIDERS: Record<FantasyProvider, { title: string; site: string }> = {
  sleeper: { title: "Sleeper", site: "https://sleeper.com" },
  espn: { title: "ESPN Fantasy", site: "https://fantasy.espn.com" },
  yahoo: { title: "Yahoo Fantasy", site: "https://football.fantasysports.yahoo.com" },
  fleaflicker: { title: "Fleaflicker", site: "https://www.fleaflicker.com" },
};

export function fetchSnapshot(cfg: FantasyLeagueConfig): Promise<FantasySnapshot> {
  switch (cfg.provider) {
    case "sleeper":
      return fetchSleeperSnapshot(cfg);
    case "espn":
      return fetchEspnSnapshot(cfg);
    case "yahoo":
      return fetchYahooSnapshot(cfg);
    case "fleaflicker":
      return fetchFleaflickerSnapshot(cfg);
  }
}

function fetchProviderPlayers(
  cfg: FantasyLeagueConfig,
  snap: FantasySnapshot,
  matchup: FantasyMatchup,
): Promise<MatchupPlayers> {
  switch (cfg.provider) {
    case "sleeper":
      return fetchSleeperPlayers(cfg, snap, matchup);
    case "espn":
      return fetchEspnPlayers(cfg, snap, matchup);
    case "yahoo":
      return fetchYahooPlayers(snap, matchup);
    case "fleaflicker":
      return fetchFleaflickerPlayers(cfg, matchup);
  }
}

const isFootball = (cfg: FantasyLeagueConfig) => ["nfl", "ffl"].includes(cfg.sport.toLowerCase());

/** Abbreviations that differ from ESPN's. */
const NFL_ALIASES: Record<string, string> = { WAS: "WSH", JAC: "JAX", LA: "LAR" };

export async function fetchMatchupPlayers(
  cfg: FantasyLeagueConfig,
  snap: FantasySnapshot,
  matchup: FantasyMatchup,
): Promise<MatchupPlayers> {
  const checkSchedule = isFootball(cfg) && snap.inSeason && snap.week !== undefined;
  const [players, games] = await Promise.all([
    fetchProviderPlayers(cfg, snap, matchup),
    // Without the schedule, players still show with the provider's own points.
    checkSchedule ? fetchNflWeek(snap.week as number).catch(() => []) : [],
  ]);

  const teams = games.flatMap((g) => [g.home, g.away].map((s) => ({ ...s.team, state: g.state })));
  const withSchedule = (p: PlayerScore): PlayerScore => {
    const abbreviation = p.proTeam && (NFL_ALIASES[p.proTeam] ?? p.proTeam);
    const team = teams.find((t) => (p.proTeamId ? t.id === p.proTeamId : t.abbreviation === abbreviation));
    if (!team) return p;
    // Providers send 0 for players whose game hasn't started, which looks like a bad game.
    return { ...p, proTeam: p.proTeam ?? team.abbreviation, points: team.state === "pre" ? undefined : p.points };
  };
  return Object.fromEntries(Object.entries(players).map(([id, list]) => [id, list.map(withSchedule)]));
}

export interface ResolvedSide {
  team?: FantasyTeam;
  teamId: string;
  score: number;
  projected?: number;
}

export function resolveMatchup(m: FantasyMatchup, snap: FantasySnapshot, myTeamId?: string): ResolvedSide[] {
  const byId = new Map(snap.teams.map((t) => [t.id, t]));
  const sides = m.sides.map((s) => ({ ...s, team: byId.get(s.teamId) }));
  // Put my team first so it reads "Me 98.4 – 87.2 Them".
  if (myTeamId && sides[1]?.teamId === myTeamId) sides.reverse();
  return sides;
}

export function myMatchup(snap: FantasySnapshot, myTeamId?: string): FantasyMatchup | undefined {
  if (!myTeamId) return undefined;
  return snap.matchups.find((m) => m.sides.some((s) => s.teamId === myTeamId));
}
