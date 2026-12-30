export type MatchState = "scheduled" | "live" | "finished" | "postponed" | "canceled";

export type Club = {
  id: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logo: string;
  /** Hex without the leading `#`, when ESPN has one that isn't plain black or white. */
  color?: string;
};

export type MatchSide = {
  club: Club;
  score?: number;
  /** The last five results before this match, oldest first, such as "WWDLW". */
  form?: string;
  winner: boolean;
};

export type MatchEvent = {
  kind: "goal" | "own-goal" | "penalty" | "yellow" | "red";
  minute: string;
  clubId: string;
  player?: string;
};

export type Match = {
  id: string;
  kickoff: Date;
  /** False when ESPN only knows the day, not the time. */
  hasKickoffTime: boolean;
  state: MatchState;
  /** Such as "67'", "HT" or "FT". */
  clock: string;
  home: MatchSide;
  away: MatchSide;
  venue?: string;
  city?: string;
  events: MatchEvent[];
  url: string;
};

export type Standing = {
  rank: number;
  club: Club;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  deductions: number;
  /** What the position leads to, such as "Champions League" or "Relegated". */
  zone?: { label: string; color: string };
};

export type Season = {
  year: number;
  name: string;
};

export type Player = {
  id: string;
  name: string;
  jersey?: string;
  position: string;
  positionGroup: PositionGroup;
  age?: number;
  nationality?: string;
  flag?: string;
  height?: string;
  injured: boolean;
  url: string;
};

export type PositionGroup = "Goalkeepers" | "Defenders" | "Midfielders" | "Forwards" | "Others";

/** Matches played close together, such as a weekend's or a midweek's games. */
export type Round = {
  id: string;
  start: Date;
  end: Date;
  matches: Match[];
};
