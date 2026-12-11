import { withCache } from "@raycast/utils";
import axios from "axios";
import { Match, Matchday, Player, Season, Standing, Team } from "../types";

// The Lega Serie A data platform behind en.legaseriea.it.
const endpoint = "https://api-sdp.legaseriea.it/v1/serie-a/football";
const headers = { Accept: "text/plain; x-api-version=1.0" };

const get = async <T>(path: string, params?: Record<string, string>) => {
  const { data } = await axios.get<T>(`${endpoint}/${path}`, {
    headers,
    params,
  });

  return data;
};

export const competitionIds = {
  serieA: "serie-a::Football_Competition::ec93b94f74294dc98ab5bcfd67fc0d88",
  coppaItalia:
    "serie-a::Football_Competition::fdee67a5d41741d7a0eafd5edca2d8ff",
};

// Newest first.
export const getSeasons = async (competitionId: string): Promise<Season[]> =>
  (await get<{ seasons: Season[] }>(`competitions/${competitionId}/seasons`))
    .seasons;

// Empty for seasons before 2023/24, which the platform has no table for.
export const getStandings = async (seasonId: string): Promise<Standing[]> =>
  (await get<{ teams: Standing[] | null }>(`seasons/${seasonId}/standings`))
    .teams ?? [];

export const getMatchdays = async (seasonId: string): Promise<Matchday[]> =>
  (await get<{ matchdays: Matchday[] }>(`seasons/${seasonId}/matchdays`))
    .matchdays;

export const getMatches = async (
  seasonId: string,
  matchdayId: string,
): Promise<Match[]> =>
  (
    await get<{ matches: Match[] }>(`seasons/${seasonId}/matches`, {
      matchdayId,
    })
  ).matches;

// The season's id is a random token, not derivable from the date, so the current one comes from the platform: cached,
// since it changes once a year.
export const getCurrentSeasonId = withCache(
  async (): Promise<string> => {
    const [season] = await getSeasons(competitionIds.serieA);
    if (!season) throw new Error("No Serie A season found");

    return season.seasonId;
  },
  { maxAge: 12 * 60 * 60 * 1000 },
);

// The matchday under way or next to be played, and the one after it. Once every matchday is played, the last one.
export const getUpcomingMatchdays = async (seasonId: string) => {
  const matchdays = await getMatchdays(seasonId);
  const index = matchdays.findIndex((m) => m.matchdayStatus !== "Played");
  const current = index < 0 ? matchdays.length - 1 : index;

  return {
    current: matchdays[current] as Matchday | undefined,
    next: index < 0 ? undefined : matchdays[current + 1],
  };
};

// The matches of the matchday the widgets show.
export const getUpcomingMatches = async (): Promise<Match[]> => {
  const seasonId = await getCurrentSeasonId();
  const { current } = await getUpcomingMatchdays(seasonId);

  return current ? getMatches(seasonId, current.matchSetId) : [];
};

export const getTeams = async (seasonId: string): Promise<Team[]> =>
  (await get<{ teams: Team[] }>(`seasons/${seasonId}/teams`)).teams;

// The site's paths use the club's short name: "inter", "hellas-verona".
export const teamSlug = (team: Pick<Team, "shortName">) =>
  team.shortName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// The platform has no public squad endpoint, so this reads the player list the club's squad page embeds in its
// React Server Components payload.
export const getSquad = async (team: Team): Promise<Player[]> => {
  const { data: html } = await axios.get<string>(
    `https://en.legaseriea.it/team/${teamSlug(team)}/squad`,
    { responseType: "text" },
  );

  const payload = [
    ...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g),
  ]
    .map(([, chunk]) => JSON.parse(`"${chunk}"`) as string)
    .join("");

  const start = payload.indexOf('"players":[{"seasonId"');
  if (start < 0) {
    throw new Error(`No squad on the ${team.shortName} page`);
  }

  // Find the array's closing bracket, skipping brackets inside strings such as names.
  const open = payload.indexOf("[", start);
  let depth = 0;
  let inString = false;
  let end = open;
  for (; end < payload.length; end++) {
    const char = payload[end];
    if (inString) {
      if (char === "\\") end++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "[") depth++;
    else if (char === "]" && --depth === 0) break;
  }

  const players: Player[] = JSON.parse(payload.slice(open, end + 1));

  // The site answers any team slug with a page, so make sure the squad is this club's.
  return players.filter((p) => p.teamId === team.teamId);
};
