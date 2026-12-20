import { LocalStorage } from "@raycast/api";

export interface FollowedTeam {
  /** `${leagueKey}:${teamId}` */
  key: string;
  leagueKey: string;
  teamId: string;
  name: string;
  abbreviation: string;
  logo?: string;
  color?: string;
}

export type FantasyProvider = "sleeper" | "espn" | "yahoo" | "fleaflicker";

export interface FantasyLeagueConfig {
  /** `${provider}:${leagueId}` */
  key: string;
  provider: FantasyProvider;
  leagueId: string;
  name: string;
  /** Provider-specific sport code: sleeper "nfl", espn "ffl", fleaflicker "NFL", yahoo game code "nfl" */
  sport: string;
  season: string;
  myTeamId?: string;
}

const TEAMS_KEY = "followed-teams";
const LEAGUES_KEY = "fantasy-leagues";

async function readList<T>(key: string): Promise<T[]> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as T[];
  } catch {
    return [];
  }
}

async function writeList<T>(key: string, list: T[]) {
  await LocalStorage.setItem(key, JSON.stringify(list));
}

export const getFollowedTeams = () => readList<FollowedTeam>(TEAMS_KEY);

export async function followTeam(team: FollowedTeam) {
  const list = await getFollowedTeams();
  if (!list.some((t) => t.key === team.key)) await writeList(TEAMS_KEY, [...list, team]);
}

export async function unfollowTeam(key: string) {
  await writeList(
    TEAMS_KEY,
    (await getFollowedTeams()).filter((t) => t.key !== key),
  );
}

export async function moveTeam(key: string, delta: -1 | 1) {
  const list = await getFollowedTeams();
  const i = list.findIndex((t) => t.key === key);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await writeList(TEAMS_KEY, list);
}

export const getFantasyLeagues = () => readList<FantasyLeagueConfig>(LEAGUES_KEY);

export async function saveFantasyLeague(league: FantasyLeagueConfig) {
  const list = await getFantasyLeagues();
  const i = list.findIndex((l) => l.key === league.key);
  if (i >= 0) list[i] = league;
  else list.push(league);
  await writeList(LEAGUES_KEY, list);
}

export async function removeFantasyLeague(key: string) {
  await writeList(
    LEAGUES_KEY,
    (await getFantasyLeagues()).filter((l) => l.key !== key),
  );
}
