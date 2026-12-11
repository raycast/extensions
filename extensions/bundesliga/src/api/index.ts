import { Cache, getPreferenceValues } from "@raycast/api";
import axios, { AxiosRequestConfig, AxiosResponse } from "axios";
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

const headers = {
  "x-api-key": apikey,
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
};

// Reads the data the page embeds in its app state. Throws when the page has none, as when the Application State ID is
// wrong, or lacks the requested data, so the caller reports it.
// Pages run to about 800 KB, so it reads the one script tag that holds the state instead of parsing the whole page.
function load(html: string, keyContains: string) {
  const tag = html.indexOf(`id="${appstateid}"`);
  if (tag < 0) {
    throw new Error(`No "${appstateid}" data on the page`);
  }

  const start = html.indexOf(">", tag) + 1;
  const state = html.slice(start, html.indexOf("</script>", start));
  const data = JSON.parse(state.replace(/&q;/g, '"').replace(/&s;/g, "'"));

  const keys = Object.keys(data).filter((k) => k.includes(keyContains));
  if (!keys.length) {
    throw new Error(`No "${keyContains}" data on the page`);
  }

  return data[keys[keys.length - 1]];
}

const cache = new Cache();
// Widgets shown together, and their polling while a match is on, ask for the same pages within moments of each other:
// reuse a page's data for this long instead of downloading it again.
const PAGE_TTL_MS = 45 * 1000;

const getPageData = async <T>(url: string, keyContains: string): Promise<T> => {
  const cached = cache.get(url);
  if (cached) {
    const { at, data } = JSON.parse(cached);
    if (Date.now() - at < PAGE_TTL_MS) return data;
  }

  const resp = await axios({ method: "get", url, headers });
  const data = load(resp.data, keyContains);
  cache.set(url, JSON.stringify({ at: Date.now(), data }));

  return data;
};

// The club list takes the DFL season id (such as DFL-SEA-0001KA), which the date can't give, so it reads the config;
// the pages use the season's name, which currentSeasonName works out without a request.
const getSeason = async (): Promise<SeasonConfig> => {
  const { data } = await axios<{ [competition: string]: SeasonConfig }>({
    method: "get",
    url: "https://wapp.bapi.bundesliga.com/config/configNode.json",
  });

  return Object.values(data)[0];
};

export const getClubs = async (): Promise<CompetitionClub> => {
  const season = await getSeason();

  const config: AxiosRequestConfig = {
    method: "get",
    url: "https://wapp.bapi.bundesliga.com/club",
    params: {
      // sort: "editorialorder",
      seasonId: season.season.dflDatalibrarySeasonId,
    },
    headers,
  };

  const { data }: AxiosResponse<CompetitionClub> = await axios(config);

  return data;
};

export const getPersons = async (club: string): Promise<Players> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url: `https://wapp.bapi.bundesliga.com/person/personsbyclub/${club}`,
    headers,
  };

  const { data }: AxiosResponse<ClubPerson> = await axios(config);

  return data.players;
};

export const getPerson = async (slug: string): Promise<Player> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url: `https://wapp.bapi.bundesliga.com/person/personbyslug/${slug}`,
    headers,
  };

  const { data }: AxiosResponse<Player> = await axios(config);

  return data;
};

// Seasons start in August, and the site lists the new season's fixtures from July: needs no request.
export const currentSeasonName = (): string => {
  const now = new Date();
  const year = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;

  return `${year}-${year + 1}`;
};

export const getTable = async (competition: string): Promise<Entry[]> => {
  const table = await getPageData<{ entries: Entry[] }>(
    `https://www.bundesliga.com/en/${competition}/table`,
    "liveTable",
  );

  return table.entries;
};

export const getFixtures = async (
  competition: string,
  matchday?: number,
): Promise<Matchday[]> => {
  const url = matchday
    ? `https://www.bundesliga.com/en/${competition}/matchday/${currentSeasonName()}/${matchday}`
    : `https://www.bundesliga.com/en/${competition}/matchday`;

  return getPageData(url, "matchesmatchday");
};

export const getMatch = async (
  url: string,
): Promise<LiveBlogEntries | undefined> => {
  const config: AxiosRequestConfig = {
    method: "get",
    url,
    headers,
  };

  const resp = await axios(config);
  const data: Matchday = load(resp.data, "matchdays");

  return data.liveBlogEntries;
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

  const { data }: AxiosResponse<Broadcasts> = await axios(config);

  return data.broadcasts;
};
