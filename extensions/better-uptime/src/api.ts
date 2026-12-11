import { getPreferenceValues } from "@raycast/api";
import { apiUrl, teamsUrl } from "./constants";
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
}

// Tokens that can access several teams have to say which team a request is for
export function getApiUrl(path: string) {
  const { teamId } = getPreferenceValues<Preferences>();
  const url = new URL(`${apiUrl}${path}`);

  if (teamId?.trim()) url.searchParams.set("team_id", teamId.trim());

  return url.toString();
}

export function getAuthHeaders() {
  const { apiKey } = getPreferenceValues<Preferences>();
  return { Authorization: `Bearer ${apiKey}` };
}

export async function apiFetch<T = unknown>(path: string, { method = "GET", body }: RequestOptions = {}) {
  const response = await fetch(getApiUrl(path), {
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

export async function fetchAllPages<T>(path: string) {
  const items: T[] = [];
  const separator = path.includes("?") ? "&" : "?";

  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await apiFetch<Page<T>>(`${path}${separator}per_page=${PAGE_SIZE}&page=${page}`);
    items.push(...result.data);

    if (!result.pagination?.next) break;
  }

  return items;
}

interface Team {
  id: string;
  attributes: { name: string; logo_url: string | null };
}

// The logo of each team, by team ID like "t123". Teams without a logo are left out.
// A team-based token can't list teams, so any failure just means no logos.
// Logos are optional, so they get a few seconds in total and never hold up what they decorate.
export async function fetchTeamLogos(timeout = LOGO_TIMEOUT) {
  const logos: Record<string, string> = {};
  const signal = AbortSignal.timeout(timeout);

  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const response = await fetch(`${teamsUrl}?per_page=${PAGE_SIZE}&page=${page}`, {
        headers: getAuthHeaders(),
        signal,
      });
      if (!response.ok) break;

      const result = (await response.json()) as Page<Team>;
      for (const team of result.data) {
        // Only https images are shown
        if (team.attributes.logo_url?.startsWith("https://")) logos[team.id] = team.attributes.logo_url;
      }

      if (!result.pagination?.next) break;
    }
  } catch {
    // The widget falls back to a generic icon
  }

  return logos;
}
