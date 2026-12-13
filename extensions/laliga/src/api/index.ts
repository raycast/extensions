import { getPreferenceValues } from "@raycast/api";
import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import {
  Gameweek,
  Match,
  MatchCommentary,
  MatchLineup,
  MatchPreviousNext,
  Round,
  Squad,
  Standing,
  Team,
} from "../types";

const { apikey } = getPreferenceValues();

const endpoint = "https://apim.laliga.com/public-service/api/v1";
const headers = {
  "Ocp-Apim-Subscription-Key": apikey,
  "Content-Language": "en",
};

const limit = 50;

export const getCurrentGameWeek = async (competition: string): Promise<Gameweek | undefined> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/subscriptions/${competition}/current-gameweek`,
    headers,
  };

  const { data } = await axios(config);

  return data.gameweek;
};

export const getTeams = async (season: string): Promise<Team[]> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/teams`,
    params: {
      subscriptionSlug: season,
      limit,
      offset: 0,
      orderField: "nickname",
      orderType: "ASC",
    },
    headers,
  };

  const { data }: AxiosResponse<Record<"teams", Team[]>> = await axios(config);

  return data.teams;
};

export const getTeam = async (team: string) => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/teams/${team}`,
    headers,
  };

  const { data }: AxiosResponse<Record<"team", Team>> = await axios(config);

  return data.team;
};

export const getStandings = async (competition: string): Promise<Standing[]> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/subscriptions/${competition}/standing`,
    headers,
  };

  const { data }: AxiosResponse<Record<"standings", Standing[]>> = await axios(config);

  return data.standings;
};

export const getMatches = async (subscriptionSlug: string, week: number): Promise<Match[]> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/matches`,
    params: {
      subscriptionSlug,
      week,
      limit,
      orderField: "date",
      orderType: "asc",
    },
    headers,
  };

  const { data }: AxiosResponse<Record<"matches", Match[]>> = await axios(config);

  return data.matches;
};

export const getPrevNextMatches = async (
  team: string,
  subscriptionSlug: string,
): Promise<MatchPreviousNext | undefined> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/matches/${team}/nextpreviousmatches`,
    params: {
      subscriptionSlug,
      previousLimit: 5,
      nextLimit: 1,
      previousOrderField: "date",
      previousOrderType: "desc",
    },
    headers,
  };

  const { data }: AxiosResponse<Record<"match_previous_next", MatchPreviousNext>> = await axios(config);

  return data.match_previous_next;
};

export const getSquad = async (team: string): Promise<Squad[]> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/teams/${team}/squad-manager`,
    params: {
      limit,
      offset: 0,
      orderField: "id",
      orderType: "DESC",
      seasonYear: currentSeasonYear(),
    },
    headers,
  };

  const { data }: AxiosResponse<Record<"squads", Squad[]>> = await axios(config);

  return data.squads;
};

export const getSubscriptionRounds = async (competition: string): Promise<Round[]> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/subscriptions/${competition}/rounds`,
    headers,
  };

  const { data }: AxiosResponse<Record<"rounds", Round[]>> = await axios(config);

  return data.rounds;
};

export const getMatchComments = async (slug: string, page: number) => {
  const offset = page * limit;

  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/matches/${slug}/comments`,
    headers,
    params: {
      limit,
      offset,
    },
  };

  const { data }: AxiosResponse<{ total: number; match_commentaries: MatchCommentary[] }> = await axios(config);

  return {
    data: data.match_commentaries,
    hasMore: offset + data.match_commentaries.length < data.total,
  };
};

export const getMatchLineups = async (slug: string): Promise<MatchLineup[]> => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `${endpoint}/matches/${slug}/lineups`,
    headers,
  };

  const {
    data,
  }: AxiosResponse<{
    [key in "home_team_lineups" | "away_team_lineups"]: MatchLineup[];
  }> = await axios(config);

  return data.home_team_lineups.concat(data.away_team_lineups);
};

// July: seasons switch over once the new one's fixtures are out.
const SEASON_START_MONTH = 6;

// The year the season under way started in, or the one about to start: needs no request.
export const currentSeasonYear = (): number => {
  const now = new Date();

  return now.getMonth() >= SEASON_START_MONTH ? now.getFullYear() : now.getFullYear() - 1;
};

export const getCurrentSeason = (): string => `laliga-easports-${currentSeasonYear()}`;

export const isFinished = (match: Match) => match.status === "FullTime";

// FirstHalf, HalfTime, SecondHalf and the like, as the Fixtures & Results command reads them.
export const isLive = (match: Match) => match.status.toLowerCase().includes("half");

/**
 * The matches of the gameweek that matters now: the current one while any of its matches is still to finish, then the
 * next one, or the current one again when there is no next one because the season is over.
 */
export const getUpcomingMatches = async (season: string): Promise<Match[]> => {
  const gameweek = await getCurrentGameWeek(season);
  if (!gameweek) return [];

  const matches = await getMatches(season, gameweek.week);
  if (matches.some((m) => !isFinished(m))) return matches;

  const next = await getMatches(season, gameweek.week + 1);

  return next.length ? next : matches;
};
