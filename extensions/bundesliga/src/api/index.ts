import { Cache, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
import * as cheerio from "cheerio";
import {
  Broadcast,
  Broadcasts,
  ClubPerson,
  CompetitionClub,
  Player,
  Players,
} from "../types";
import {
  Entry,
  LiveBlogEntries,
  Matchday,
  SeasonConfig,
} from "../types/firebase";

const { apikey, appstateid } = getPreferenceValues();
const cache = new Cache();

const headers = {
  "x-api-key": apikey,
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
};

// Reads the data the page embeds in its app state. Throws when the page has none, as when the Application State ID is
// wrong, so the caller reports it.
function load(html: string, keyContains: string) {
  const $ = cheerio.load(html);
  const state = $(`#${appstateid}`).html();
  if (!state) {
    throw new Error(`No "${appstateid}" data on the page`);
  }

  const data = JSON.parse(state.replace(/&q;/g, '"').replace(/&s;/g, "'"));

  const keys = Object.keys(data).filter((k) => k.includes(keyContains));

  return keys.length ? data[keys[keys.length - 1]] : {};
}

// const cfgKey = "bundesliga_config";
const getSeason = async (): Promise<SeasonConfig | undefined> => {
  try {
    // const has = cache.has(cfgKey);

    // let data;
    // if (has) {
    //   data = cache.get(cfgKey);
    // } else {
    const resp = await axios({
      method: "get",
      url: "https://wapp.bapi.bundesliga.com/config/configNode.json",
    });

    const data = resp.data;
    cache.set(
      "bundesliga_config",
      typeof data === "string" ? data : JSON.stringify(resp.data),
    );
    // }

    const cfg: { [com: string]: SeasonConfig } =
      typeof data === "string" ? JSON.parse(data) : data;

    return Object.values(cfg)[0];
  } catch (e) {
    showFailureToast(e);

    return undefined;
  }
};

export const getClubs = async (): Promise<CompetitionClub> => {
  const season = await getSeason();

  const config: AxiosRequestConfig = {
    method: "get",
    url: "https://wapp.bapi.bundesliga.com/club",
    params: {
      // sort: "editorialorder",
      seasonId: season?.season.dflDatalibrarySeasonId,
    },
    headers,
  };

  try {
    const { data }: AxiosResponse<CompetitionClub> = await axios(config);

    return data;
  } catch (e) {
    showFailureToast(e);

    return {};
  }
};

export const getPersons = async (club: string): Promise<Players> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url: `https://wapp.bapi.bundesliga.com/person/personsbyclub/${club}`,
    headers,
  };

  try {
    const { data }: AxiosResponse<ClubPerson> = await axios(config);

    return data.players;
  } catch (e) {
    showFailureToast(e);

    return {};
  }
};

export const getPerson = async (slug: string): Promise<Player | undefined> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url: `https://wapp.bapi.bundesliga.com/person/personbyslug/${slug}`,
    headers,
  };

  try {
    const { data }: AxiosResponse<Player> = await axios(config);

    return data;
  } catch (e) {
    showFailureToast(e);

    return undefined;
  }
};

// Seasons start in August, and the site lists the new season's fixtures from July: needs no request.
export const currentSeasonName = (): string => {
  const now = new Date();
  const year = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;

  return `${year}-${year + 1}`;
};

export const getTable = async (competition: string): Promise<Entry[]> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url: `https://www.bundesliga.com/en/${competition}/table`,
    headers,
  };

  const resp = await axios(config);
  const data = load(resp.data, "liveTable");

  return data.entries || [];
};

export const getFixtures = async (
  competition: string,
  matchday?: number,
): Promise<Matchday[]> => {
  const url = matchday
    ? `https://www.bundesliga.com/en/${competition}/matchday/${currentSeasonName()}/${matchday}`
    : `https://www.bundesliga.com/en/${competition}/matchday`;

  const config: AxiosRequestConfig = {
    method: "get",
    url,
    headers,
  };

  const resp = await axios(config);
  const data = load(resp.data, "matchesmatchday");

  return Array.isArray(data) ? data : [];
};

export const getMatch = async (
  url: string,
): Promise<LiveBlogEntries | undefined> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url,
    headers,
  };

  try {
    const resp = await axios(config);
    const data: Matchday = load(resp.data, "matchdays");

    return data.liveBlogEntries;
  } catch (e) {
    showFailureToast(e);

    return undefined;
  }
};

export const getBroadcasters = async (
  competition: string,
  season: string,
  matchday: string,
): Promise<Broadcast[]> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url: `https://wapp.bapi.bundesliga.com/broadcasts/${competition}/${matchday}`,
    headers,
  };

  try {
    const { data }: AxiosResponse<Broadcasts> = await axios(config);

    return data.broadcasts;
  } catch (e) {
    showFailureToast(e);

    return [];
  }
};
