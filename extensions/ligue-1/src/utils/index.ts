import { Match } from "../types";

// A season runs from July to May and is named after the year it starts.
const SEASON_START_MONTH = 6;

export const currentSeasonYear = (date = new Date()): number =>
  date.getMonth() >= SEASON_START_MONTH
    ? date.getFullYear()
    : date.getFullYear() - 1;

export const isFinished = (match: Match) => match.period === "fullTime";

export const getMatchUrl = (match: Match) =>
  `https://ligue1.com/en/match-sheet/${match.matchId}`;

// Club ids carry the season (l1_championship_club_2026_13); the number at the end stays the same from one to the next.
export const clubNumber = (clubId: string) => clubId.split("_").pop() ?? "";
