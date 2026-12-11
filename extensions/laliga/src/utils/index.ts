import { Color, Icon, Image } from "@raycast/api";
import { isFinished, isLive } from "../api";
import { Match } from "../types";

export type MatchResult = "W" | "D" | "L";

export const resultColor: Record<MatchResult, Color> = {
  W: Color.Green,
  D: Color.SecondaryText,
  L: Color.Red,
};

export const getMatchResult = (match: Match, teamSlug: string): MatchResult => {
  if (match.home_score === match.away_score) return "D";

  const homeWon = match.home_score > match.away_score;

  return homeWon === (match.home_team.slug === teamSlug) ? "W" : "L";
};

export const getMatchUrl = (match: Match) => `https://www.laliga.com/en-GB/match/${match.slug}`;

export const getClubUrl = (slug: string) => `https://www.laliga.com/en-GB/clubs/${slug}`;

export const getMatchStatusIcon = (match: Match): Image.ImageLike => {
  if (isLive(match)) return { source: Icon.Livestream, tintColor: Color.Red };
  if (isFinished(match)) return { source: Icon.CheckCircle, tintColor: Color.Green };

  return match.time ? Icon.Calendar : Icon.Clock;
};
