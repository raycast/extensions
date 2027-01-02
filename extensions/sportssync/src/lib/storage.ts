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

const hasStrings = (v: unknown, fields: string[]) =>
  typeof v === "object" && v !== null && fields.every((f) => typeof (v as Record<string, unknown>)[f] === "string");

const isFollowedTeam = (v: unknown): v is FollowedTeam =>
  hasStrings(v, ["key", "leagueKey", "teamId", "name", "abbreviation"]);

const PROVIDERS: string[] = ["sleeper", "espn", "yahoo", "fleaflicker"] satisfies FantasyProvider[];

const isFantasyLeague = (v: unknown): v is FantasyLeagueConfig =>
  hasStrings(v, ["key", "provider", "leagueId", "name", "sport", "season"]) &&
  PROVIDERS.includes((v as FantasyLeagueConfig).provider);

/** Skips damaged entries, so one bad entry can't stop every command and widget from loading. */
async function readList<T>(key: string, isValid: (v: unknown) => v is T): Promise<T[]> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(isValid) : [];
  } catch {
    return [];
  }
}

async function writeList<T>(key: string, list: T[]) {
  await LocalStorage.setItem(key, JSON.stringify(list));
}

// Each change reads the list and writes it back, so changes run one at a time
// to keep two quick actions from overwriting each other.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

export const getFollowedTeams = () => readList(TEAMS_KEY, isFollowedTeam);

export const followTeam = (team: FollowedTeam) =>
  serial(async () => {
    const list = await getFollowedTeams();
    if (!list.some((t) => t.key === team.key)) await writeList(TEAMS_KEY, [...list, team]);
  });

export const unfollowTeam = (key: string) =>
  serial(async () =>
    writeList(
      TEAMS_KEY,
      (await getFollowedTeams()).filter((t) => t.key !== key),
    ),
  );

export const moveTeam = (key: string, delta: -1 | 1) =>
  serial(async () => {
    const list = await getFollowedTeams();
    const i = list.findIndex((t) => t.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    await writeList(TEAMS_KEY, list);
  });

export const getFantasyLeagues = () => readList(LEAGUES_KEY, isFantasyLeague);

/** Changes a saved league, e.g. to set My Team. */
export const updateFantasyLeague = (league: FantasyLeagueConfig) =>
  serial(async () => {
    const list = await getFantasyLeagues();
    const i = list.findIndex((l) => l.key === league.key);
    if (i < 0) return;
    list[i] = league;
    await writeList(LEAGUES_KEY, list);
  });

/** Adds a league. Returns false, changing nothing, when it is already saved. */
export const addFantasyLeague = (league: FantasyLeagueConfig) =>
  serial(async () => {
    const list = await getFantasyLeagues();
    if (list.some((l) => l.key === league.key)) return false;
    await writeList(LEAGUES_KEY, [...list, league]);
    return true;
  });

export const removeFantasyLeague = (key: string) =>
  serial(async () =>
    writeList(
      LEAGUES_KEY,
      (await getFantasyLeagues()).filter((l) => l.key !== key),
    ),
  );
