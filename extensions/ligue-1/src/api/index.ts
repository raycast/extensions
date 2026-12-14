import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import sortBy from "lodash.sortby";
import {
  ClubIdentity,
  L1GameWeeks,
  L1Matches,
  L1Standings,
  Match,
  Standing,
} from "../types";
import { currentSeasonYear, isFinished } from "../utils";

export const LIGUE_1 = "1";

export const getClubs = async (str: string): Promise<ClubIdentity[]> => {
  const [season, competition] = str.split("_");
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `https://ma-api.ligue1.fr/championship-standings/${competition}/general`,
    params: { season },
  };

  const { data }: AxiosResponse<L1Standings> = await axios(config);

  const clubs = Object.values(data.standings).map((s) => s.clubIdentity);
  return sortBy(clubs, "name");
};

export const getTable = async (str: string): Promise<Standing[]> => {
  const [season, competition] = str.split("_");
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `https://ma-api.ligue1.fr/championship-standings/${competition}/general`,
    params: { season },
  };

  const { data }: AxiosResponse<L1Standings> = await axios(config);

  return Object.values(data.standings);
};

export const getMatches = async (
  str: string,
  gameweek?: number,
): Promise<Match[]> => {
  const [season, competition] = str.split("_");

  const config: AxiosRequestConfig = {
    method: "GET",
    url: `https://ma-api.ligue1.fr/championship-matches/championship/${competition}/game-week/${gameweek}`,
    params: {
      season,
    },
  };

  const { data }: AxiosResponse<L1Matches> = await axios(config);

  return data.matches;
};

const getNearestGameWeeks = async (competition: string) => {
  const config: AxiosRequestConfig = {
    method: "GET",
    url: `https://ma-api.ligue1.fr/championship-calendar/${competition}/nearest-game-weeks`,
  };

  const { data }: AxiosResponse<L1GameWeeks> = await axios(config);

  return data.nearestGameWeeks;
};

export const getGameWeeks = async (str: string): Promise<number> => {
  const [, competition] = str.split("_");
  const { currentGameWeek } = await getNearestGameWeeks(competition);

  return currentGameWeek.gameWeekNumber;
};

// The season and the game weeks the widgets look at: the current one and, when the calendar has it, the next.
export const getUpcomingGameWeeks = async (competition = LIGUE_1) => {
  const { currentGameWeek, nextGameWeek } =
    await getNearestGameWeeks(competition);

  return {
    season: `${currentSeasonYear()}_${competition}`,
    current: currentGameWeek.gameWeekNumber,
    next: nextGameWeek?.gameWeekNumber,
  };
};

// The current game week's matches while any is still to finish, then the next game week's: what the widgets show.
export const getUpcomingMatches = async (
  competition = LIGUE_1,
): Promise<Match[]> => {
  const { season, current, next } = await getUpcomingGameWeeks(competition);

  const matches = await getMatches(season, current);
  if (next === undefined || matches.some((m) => !isFinished(m))) {
    return matches;
  }

  const following = await getMatches(season, next);

  return following.length ? following : matches;
};
