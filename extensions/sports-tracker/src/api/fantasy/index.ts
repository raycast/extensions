import { FantasyLeagueConfig, FantasyProvider } from "../../lib/storage";
import { fetchEspnPlayers, fetchEspnSnapshot } from "./espn";
import { fetchFleaflickerPlayers, fetchFleaflickerSnapshot } from "./fleaflicker";
import { fetchSleeperPlayers, fetchSleeperSnapshot } from "./sleeper";
import { FantasyMatchup, FantasySnapshot, FantasyTeam, MatchupPlayers } from "./types";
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

export function fetchMatchupPlayers(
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
