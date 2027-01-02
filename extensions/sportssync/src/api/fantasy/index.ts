import { FantasyLeagueConfig, FantasyProvider } from "../../lib/storage";
import { fetchNflWeek, Game } from "../espn";
import { fetchEspnMatchup, fetchEspnSnapshot } from "./espn";
import { fetchFleaflickerPlayers, fetchFleaflickerSnapshot, forgetFleaflickerDays } from "./fleaflicker";
import { fetchSleeperMatchup, fetchSleeperSnapshot } from "./sleeper";
import {
  FantasyMatchup,
  FantasySnapshot,
  FantasyTeam,
  findMatchup,
  LoadedMatchup,
  MatchupPlayers,
  PlayerScore,
} from "./types";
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

async function fetchProviderMatchup(cfg: FantasyLeagueConfig, teamId?: string): Promise<LoadedMatchup> {
  if (cfg.provider === "sleeper") return fetchSleeperMatchup(cfg, teamId);
  if (cfg.provider === "espn") return fetchEspnMatchup(cfg, teamId);

  const snap = await fetchSnapshot(cfg);
  const matchup = findMatchup(snap, teamId);
  if (!matchup) return { snap, players: {} };
  const players =
    cfg.provider === "yahoo"
      ? await fetchYahooPlayers(snap, matchup)
      : await fetchFleaflickerPlayers(cfg, snap, matchup);
  return { snap, matchup, players };
}

/** Drops saved parts of a matchup, so the next load downloads all of it again. */
export function forgetSavedMatchup(cfg: FantasyLeagueConfig, matchupId: string) {
  if (cfg.provider === "fleaflicker") forgetFleaflickerDays(cfg, matchupId);
}

const isFootball = (cfg: FantasyLeagueConfig) => ["nfl", "ffl"].includes(cfg.sport.toLowerCase());

/** Abbreviations that differ from ESPN's. */
const NFL_ALIASES: Record<string, string> = { WAS: "WSH", JAC: "JAX", LA: "LAR" };

/** The league and player scores for `teamId`'s current matchup. */
export async function fetchMatchup(cfg: FantasyLeagueConfig, teamId?: string): Promise<LoadedMatchup> {
  // Without the schedule, players still show with the provider's own points.
  const currentWeek = isFootball(cfg) ? fetchNflWeek().catch(() => undefined) : undefined;
  const loaded = await fetchProviderMatchup(cfg, teamId);
  const { snap, matchup } = loaded;
  if (!currentWeek || !matchup || !snap.inSeason || snap.week === undefined) return loaded;

  let schedule = await currentWeek;
  if (schedule && schedule.week !== snap.week) schedule = await fetchNflWeek(snap.week).catch(() => undefined);
  return { ...loaded, players: markNotStarted(loaded.players, schedule?.games ?? []) };
}

function markNotStarted(players: MatchupPlayers, games: Game[]): MatchupPlayers {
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
