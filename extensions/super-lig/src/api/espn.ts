// The parts of ESPN's public soccer API the extension reads. ESPN documents none of it, so every field that isn't
// always there is optional, and the mappers in ./index.ts decide what to do without it.

const SITE_API = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const STANDINGS_API = "https://site.api.espn.com/apis/v2/sports/soccer";

export const LEAGUE = "tur.1";

const TIMEOUT_MS = 15_000;

export class EspnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EspnError";
  }
}

const request = async <T>(url: string): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timed out" : "failed";
    throw new EspnError(`The request to ESPN ${reason}. Check your connection and try again.`);
  }

  if (!response.ok) {
    throw new EspnError(`ESPN answered with ${response.status} ${response.statusText}.`.trim());
  }

  return (await response.json()) as T;
};

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();

  return text ? `?${text}` : "";
};

export type RawLogo = { href: string; rel?: string[] };

export type RawTeam = {
  id: string;
  displayName: string;
  shortDisplayName?: string;
  abbreviation?: string;
  color?: string;
  logo?: string;
  logos?: RawLogo[];
};

export type RawCompetitor = {
  id: string;
  homeAway: "home" | "away";
  winner?: boolean;
  score?: string | { value?: number; displayValue?: string };
  form?: string;
  team: RawTeam;
};

export type RawStatus = {
  displayClock?: string;
  type: { name: string; state: "pre" | "in" | "post"; completed: boolean; shortDetail?: string };
};

export type RawDetail = {
  type: { text: string };
  clock?: { displayValue?: string };
  team?: { id: string };
  scoringPlay?: boolean;
  redCard?: boolean;
  yellowCard?: boolean;
  penaltyKick?: boolean;
  ownGoal?: boolean;
  shootout?: boolean;
  athletesInvolved?: { displayName: string }[];
};

export type RawEvent = {
  id: string;
  date: string;
  timeValid?: boolean;
  season?: { year: number; slug?: string };
  status: RawStatus;
  links?: { rel: string[]; href: string }[];
  competitions?: {
    venue?: { fullName?: string; address?: { city?: string } };
    competitors?: RawCompetitor[];
    details?: RawDetail[];
    status?: RawStatus;
  }[];
};

export type RawScoreboard = {
  leagues?: { season?: { year: number; displayName?: string } }[];
  events?: RawEvent[];
};

export type RawStandingEntry = {
  team: RawTeam;
  note?: { color?: string; description?: string; rank?: number };
  stats: { name: string; value?: number; displayValue?: string }[];
};

export type RawStandings = {
  seasons?: { year: number; displayName: string }[];
  children?: { standings: { season?: number; seasonDisplayName?: string; entries: RawStandingEntry[] } }[];
};

export type RawAthlete = {
  id: string;
  displayName: string;
  jersey?: string;
  age?: number;
  displayHeight?: string;
  citizenship?: string;
  flag?: { href?: string };
  position?: { displayName?: string; abbreviation?: string };
  injuries?: unknown[];
  links?: { rel: string[]; href: string }[];
};

export type RawRoster = { athletes?: RawAthlete[] };

export type RawTeams = { sports?: { leagues?: { teams?: { team: RawTeam }[] }[] }[] };

export const fetchScoreboard = (dates?: string) =>
  request<RawScoreboard>(`${SITE_API}/${LEAGUE}/scoreboard${query({ dates, limit: dates ? 1000 : undefined })}`);

export const fetchStandings = (season?: number) =>
  request<RawStandings>(`${STANDINGS_API}/${LEAGUE}/standings${query({ season })}`);

export const fetchTeams = () => request<RawTeams>(`${SITE_API}/${LEAGUE}/teams`);

export const fetchRoster = (teamId: string) =>
  request<RawRoster>(`${SITE_API}/${LEAGUE}/teams/${encodeURIComponent(teamId)}/roster`);
