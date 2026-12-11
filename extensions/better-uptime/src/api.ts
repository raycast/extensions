import { getPreferenceValues } from "@raycast/api";
import { apiUrl, teamsUrl } from "./constants";
import { getTeamId } from "./team";
import { getResponseErrorMessage } from "./utils";

// The API returns 50 results per page by default and accepts up to 250
const PAGE_SIZE = 250;
// A safety net so a misbehaving response can't keep us requesting pages forever
const MAX_PAGES = 40;
// How long team logos may take before the generic icon is used instead, in milliseconds
const LOGO_TIMEOUT = 4000;

interface Page<T> {
  data: T[];
  pagination?: { next?: string | null };
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  // The team to limit the request to. Defaults to the selected team.
  teamId?: string;
}

// Tokens that can access several teams can be limited to one, picked with Switch Team or set in the preferences.
// Anything that makes several requests reads the selected team once and passes it to each of them, so that a switch
// made halfway through can't mix two teams' results.
export function getApiUrl(path: string, teamId = getTeamId()) {
  const url = new URL(`${apiUrl}${path}`);

  if (teamId) url.searchParams.set("team_id", teamId);

  return url.toString();
}

export function getAuthHeaders() {
  const { apiKey } = getPreferenceValues<Preferences>();
  return { Authorization: `Bearer ${apiKey}` };
}

export async function apiFetch<T = unknown>(path: string, { method = "GET", body, teamId }: RequestOptions = {}) {
  const response = await fetch(getApiUrl(path, teamId), {
    method,
    headers: {
      ...getAuthHeaders(),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(await getResponseErrorMessage(response));
  }

  // Deletes answer with an empty body
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

// `pageSize` is for the resources that accept fewer than 250 results per page, like incidents with 50
export async function fetchAllPages<T>(path: string, teamId = getTeamId(), pageSize = PAGE_SIZE) {
  const items: T[] = [];
  const separator = path.includes("?") ? "&" : "?";

  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await apiFetch<Page<T>>(`${path}${separator}per_page=${pageSize}&page=${page}`, { teamId });
    items.push(...result.data);

    if (!result.pagination?.next) break;
  }

  return items;
}

export interface Team {
  id: string;
  attributes: { name: string; logo_url: string | null };
}

// Adds every team the token can list to `teams`, so that whatever was loaded before a failure is kept
async function loadTeams(teams: Team[], signal?: AbortSignal) {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const response = await fetch(`${teamsUrl}?per_page=${PAGE_SIZE}&page=${page}`, {
      headers: getAuthHeaders(),
      signal,
    });
    if (!response.ok) throw new Error(await getResponseErrorMessage(response));

    const result = (await response.json()) as Page<Team>;
    teams.push(...result.data);

    if (!result.pagination?.next) break;
  }
}

// Every team the token can access. Only a global API token can list teams; a team-based one is refused.
export async function fetchTeams() {
  const teams: Team[] = [];
  await loadTeams(teams);

  return teams;
}

// The logo of each team, by team ID like "t123". Teams without a logo are left out.
// A team-based token can't list teams, so any failure just means no logos.
// Logos are optional, so they get a few seconds in total and never hold up what they decorate.
export async function fetchTeamLogos(timeout = LOGO_TIMEOUT) {
  const teams: Team[] = [];

  try {
    await loadTeams(teams, AbortSignal.timeout(timeout));
  } catch {
    // Whatever loaded in time is used, and the rest falls back to a generic icon
  }

  const logos: Record<string, string> = {};
  for (const team of teams) {
    // Only https images are shown
    if (team.attributes.logo_url?.startsWith("https://")) logos[team.id] = team.attributes.logo_url;
  }

  return logos;
}
