import { getPreferenceValues } from "@raycast/api";
import { teamSlug } from "../api";
import { Match, Team } from "../types";

const { language } = getPreferenceValues<Preferences>();

// The Italian site lives on www, the English one on en.
export const siteUrl =
  language === "it" ? "https://www.legaseriea.it" : "https://en.legaseriea.it";

// Logos and pictures come from the platform as paths under its media host.
export const mediaUrl = (path?: string | null) =>
  path ? `https://media-sdp.legaseriea.it/${path}` : undefined;

export const teamUrl = (team: Team) => `${siteUrl}/team/${teamSlug(team)}`;

export const matchUrl = (match: Match, competition = "serie-a") =>
  `${siteUrl}/${competition}/match/${match.matchId.split("::").pop()}/${teamSlug(match.home)}-vs-${teamSlug(match.away)}`;

// The minute in play, with any added time: "67'", "90'+4".
export const matchClock = (match: Match) =>
  Number(match.additionalTime) > 0
    ? `${match.time}'+${match.additionalTime}`
    : `${match.time}'`;
