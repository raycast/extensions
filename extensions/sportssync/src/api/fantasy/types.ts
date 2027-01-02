export interface FantasyTeam {
  id: string;
  name: string;
  owner?: string;
  avatar?: string;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst?: number;
  /** Standing position, 1 = first */
  rank?: number;
}

export interface MatchupSide {
  teamId: string;
  score: number;
  projected?: number;
}

export interface FantasyMatchup {
  id: string;
  sides: MatchupSide[];
}

/** One rostered player's score for the current matchup. */
export interface PlayerScore {
  id: string;
  name: string;
  /** Lineup slot, e.g. "FLEX" */
  slot?: string;
  position?: string;
  /** Real-life team abbreviation */
  proTeam?: string;
  /** ESPN's id for that team, when the provider sends an id instead of an abbreviation */
  proTeamId?: string;
  /** Missing until the player's game starts */
  points?: number;
  starter: boolean;
}

/** Players for each side of a matchup, keyed by fantasy team id. */
export type MatchupPlayers = Record<string, PlayerScore[]>;

export interface FantasySnapshot {
  leagueName: string;
  /** False before the draft and after the season (or playoffs) end. */
  inSeason: boolean;
  /** Current week / matchup period */
  week?: number;
  teams: FantasyTeam[];
  matchups: FantasyMatchup[];
  url?: string;
  /** Fleaflicker, outside football: days of the matchup that have started, newest first */
  days?: number[];
}

export interface LoadedMatchup {
  snap: FantasySnapshot;
  /** Missing when the team has no matchup this week */
  matchup?: FantasyMatchup;
  players: MatchupPlayers;
}

export function findMatchup(snap: FantasySnapshot, teamId?: string): FantasyMatchup | undefined {
  return teamId ? snap.matchups.find((m) => m.sides.some((s) => s.teamId === teamId)) : undefined;
}

/** A league found while browsing a provider account, ready to be saved. */
export interface DiscoveredLeague {
  leagueId: string;
  name: string;
  sport: string;
  season: string;
  myTeamId?: string;
  avatar?: string;
}

export function recordString(t: FantasyTeam): string {
  return t.ties ? `${t.wins}-${t.losses}-${t.ties}` : `${t.wins}-${t.losses}`;
}

export function sortStandings(teams: FantasyTeam[]): FantasyTeam[] {
  return [...teams].sort((a, b) => {
    if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank;
    const pctA = (a.wins + a.ties / 2) / Math.max(1, a.wins + a.losses + a.ties);
    const pctB = (b.wins + b.ties / 2) / Math.max(1, b.wins + b.losses + b.ties);
    return pctB - pctA || b.pointsFor - a.pointsFor;
  });
}

export function formatPoints(n: number | undefined): string {
  if (n === undefined || Number.isNaN(n)) return "-";
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}
