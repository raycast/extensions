import { Color, Icon, Image } from "@raycast/api";
import { format } from "date-fns";
import { currentSeasonName } from "../api";
import { Matchday } from "../types/firebase";

export const getFlagEmoji = (isoCode: string) => {
  if (isoCode === "GB-ENG") {
    return "🏴󠁧󠁢󠁥󠁮󠁧󠁿";
  }
  if (isoCode === "GB-WLS") {
    return "🏴󠁧󠁢󠁷󠁬󠁳󠁿";
  }
  if (isoCode === "GB-SCT") {
    return "🏴󠁧󠁢󠁳󠁣󠁴󠁿";
  }
  if (isoCode === "GB-NIR") {
    // The only official flag in Northern Ireland is the Union Flag of the United Kingdom.
    return "🇬🇧";
  }

  return isoCode
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
};

export const positionMap = new Map<string, string>([
  ["GOALKEEPER", "Goalkeeper"],
  ["DEFENSE", "Defender"],
  ["MIDFIELD", "Midfielder"],
  ["ATTACK", "Striker"],
]);

export const convertToLocalTime = (time: string, outputFormat?: string) => {
  return format(new Date(time), outputFormat || "EEEE dd-MMM-yyyy, HH:mm");
};

// The top flight, as it appears in bundesliga.com URLs.
export const BUNDESLIGA = "bundesliga";

export const TOTAL_MATCHDAYS = 34;

// A match that kicked off this long ago may still be in progress.
export const LIVE_WINDOW_HOURS = 3;

export const isFinished = (match: Matchday) =>
  match.matchStatus.toLowerCase().includes("final");

export const isLive = (match: Matchday) =>
  match.matchStatus.toLowerCase().includes("half");

// Undefined while the kick-off time isn't set, as for matchdays far ahead.
export const getKickoffDate = (match: Matchday) =>
  match.plannedKickOff ? new Date(match.plannedKickOff) : undefined;

export const getMatchStatusIcon = (match: Matchday): Image.ImageLike => {
  if (isLive(match)) return { source: Icon.Livestream, tintColor: Color.Red };
  if (isFinished(match)) {
    return { source: Icon.CheckCircle, tintColor: Color.Green };
  }

  return getKickoffDate(match) ? Icon.Calendar : Icon.Clock;
};

// Such as "BVB 2–1 FCB"; a match just kicked off may have no score yet.
export const formatScore = ({ teams, score }: Matchday) =>
  `${teams.home.threeLetterCode} ${score?.home.live ?? 0}–${score?.away.live ?? 0} ${teams.away.threeLetterCode}`;

export const getMatchUrl = (match: Matchday) =>
  `https://www.bundesliga.com/en/${BUNDESLIGA}/matchday/${currentSeasonName()}/${match.matchday}/${match.slugs.slugLong}`;

export const getClubUrl = (slug: string, competition = BUNDESLIGA) =>
  `https://www.bundesliga.com/en/${competition}/clubs/${slug}`;
