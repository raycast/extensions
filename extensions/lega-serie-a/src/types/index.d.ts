// Shapes from the Lega Serie A data platform at api-sdp.legaseriea.it, trimmed to the fields the extension reads.

export interface Season {
  seasonId: string;
  seasonName: string;
  competitionId: string;
}

export interface TeamImagery {
  teamLogo: string | null;
  teamLogoLight: string | null;
  teamImage: string | null;
}

export interface Stadium {
  id: string;
  name: string;
  cityName: string;
  country: string;
  address: string;
  capacity: number | null;
  yearOfConstruction: number | null;
  imagery: { stadiumImage: string | null };
}

export interface Team {
  teamId: string;
  shortName: string;
  officialName: string;
  acronymName: string;
  mediaName: string;
  mediaShortName: string;
  stadium: Stadium | null;
  imagery: TeamImagery;
}

export interface FormValue {
  formLabel: string;
  formLabelAbbreviation: string;
  formType: string;
}

export interface Stat {
  statsId: string;
  statsLabel: string;
  statsValue: number | string | FormValue[] | null;
}

export interface Standing extends Team {
  stats: Stat[];
}

export interface Matchday {
  matchSetId: string;
  name: string;
  shortName: string;
  startDateUtc: string | null;
  endDateUtc: string | null;
  // "Played", "Fixture", …
  matchdayStatus: string;
}

export type MatchStatus =
  | "UPCOMING"
  | "LIVE"
  | "FINISHED"
  | "POSTPONED"
  | "CANCELED"
  | "SUSPENDED"
  | "ABANDONED";

export interface Match {
  matchId: string;
  status: MatchStatus;
  phase: string;
  matchDateUtc: string;
  isUnknownKickOffTime: boolean;
  // The minute in play, and the added time, as strings.
  time: string;
  additionalTime: string;
  home: Team;
  away: Team;
  providerHomeScore: number | null;
  providerAwayScore: number | null;
  stadiumName: string;
  cityName: string;
  matchSet: Matchday;
  editorial?: {
    broadcasters?: Record<string, string>;
    highlightsUrl?: string;
    ticketsUrl?: string;
  };
}

export interface Player {
  playerId: string;
  playerSlug: string;
  playerUrl: string;
  shortName: string;
  shirtName: string;
  mediaFirstName?: string;
  mediaLastName: string;
  // "1" to "4", goalkeeper to forward.
  role: string;
  roleLabel: string;
  nationality: string;
  nationalityImage?: string;
  dateOfBirth: string;
  bibNumber?: string;
  playerImage?: string;
  height?: string;
  weight?: string;
  teamId: string;
}
