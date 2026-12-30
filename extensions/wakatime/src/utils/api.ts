import { format } from "date-fns";
import { getPreferenceValues } from "@raycast/api";

import { SignInRequired } from "./session";
import { session } from "./oauth";
import { KNOWN_RANGES } from ".";
import { authorization, defaultApiUrl, isWakaTime, shouldUseOAuth } from "./auth";

/**
 * It takes an endpoint and returns a promise that resolves to an object with an ok property and either
 * a data property or an error property
 * @param {string} endpoint - string - The endpoint to hit.
 * @returns A function that returns a promise that resolves to a RouteResponse<T>
 */
async function routeHandler<T extends object>(endpoint: string): Promise<Types.RouteResponse<T>> {
  const { apiBaseUrl, apiKey } = getPreferenceValues<{ apiBaseUrl?: string; apiKey?: string }>();
  const baseURL = apiBaseUrl?.trim().replace(/\/+$/, "") || defaultApiUrl;

  try {
    const oauth = shouldUseOAuth(apiKey, baseURL);
    if (!oauth && !apiKey?.trim()) {
      return { ok: false, error: "Enter your server API key in extension preferences.", recovery: "preferences" };
    }
    const token = oauth ? await session.token() : undefined;
    const res = await fetch(`${baseURL}${endpoint}`, {
      signal: AbortSignal.timeout(20000),
      headers: { Authorization: token ? `Bearer ${token}` : authorization(apiKey, baseURL) },
    });
    if (res.status === 401) {
      if (token) {
        await session.invalidate(token);
        throw new SignInRequired("Your WakaTime session expired. Reopen the command to sign in again.");
      }
      return {
        ok: false,
        recovery: "preferences",
        error: isWakaTime(baseURL)
          ? "Enter a personal token from wakatime.com/oauth in extension preferences. Plugin keys are write-only."
          : "Authentication failed. Check your server URL and API key in extension preferences.",
      };
    }
    if (res.status === 403 && isWakaTime(baseURL)) {
      throw new Error("Access denied. Check your OAuth token’s read permissions and WakaTime plan.");
    }
    const result = (await res.json()) as T | { error: string } | { errors: string[] };

    if ("error" in result) throw new Error(result.error);
    if ("errors" in result) throw new Error(result.errors.join(", "));
    if (!res.ok) throw new Error(`WakaTime request failed (HTTP ${res.status})`);

    return { ok: true, result };
  } catch (error) {
    return {
      ok: false,
      error: (error as Error).message,
      recovery: error instanceof SignInRequired ? "sign-in" : undefined,
    };
  }
}

/**
 * It fetches the current user from the WakaTime API and returns the response as a User object
 * @returns WakaTime.User
 */
export const getUser = () => routeHandler<WakaTime.User>(`/users/current`);

/**
 * It fetches the current user's projects from the WakaTime API and returns the response as a `WakaTime.Projects` object
 * @returns `WakaTime.Projects`
 */
export const getProjects = () => routeHandler<WakaTime.Projects>(`/users/current/projects`);

/**
 * It takes a key and a start date, and returns a promise that resolves to a WakaTime.Summary object
 * @param {string} key - The key of the summary you want to get.
 * @param {Date} start - The start date of the summary.
 * @returns A promise that resolves to a WakaTime.Summary object.
 */
export const getSummary: {
  (key: WakaTime.KNOWN_RANGE): ReturnType<typeof routeHandler<WakaTime.Summary>>;
  (key: string, start: Date): ReturnType<typeof routeHandler<WakaTime.Summary>>;
} = (key: string, start?: Date) => {
  if (KNOWN_RANGES[key as WakaTime.KNOWN_RANGE] != null) {
    return routeHandler<WakaTime.Summary>(`/users/current/summaries?range=${key}`);
  }

  if (start == null) throw new Error("Start date must be provided for custom ranges.");

  const end = /^last/i.test(key) ? new Date() : start;
  const query = `?start=${format(start, "yyyy-MM-dd")}&end=${format(end, "yyyy-MM-dd")}`;

  return routeHandler<WakaTime.Summary>(`/users/current/summaries${query}`);
};

/**
 * It fetches the leaderboard data from the WakaTime API and returns it as a `WakaTime.LeaderBoard` object
 * @param {string} [id] - The id of the leaderboard you want to get. If you don't pass an id, you'll
 * get the default public leaderboard.
 */
export const getLeaderBoard = ({ id, page }: { id?: string; page?: number } = {}) => {
  const query = page == undefined ? "" : `?page=${page}`;
  return routeHandler<WakaTime.LeaderBoard>(id ? `/users/current/leaderboards/${id}${query}` : `/leaders${query}`);
};

/**
 * It fetches the user's private leaderboards from the WakaTime API and returns it as a `WakaTime.PrivateLeaderBoards` object
 * @returns `WakaTime.PrivateLeaderBoards`
 */
export const getPrivateLeaderBoards = () => routeHandler<WakaTime.PrivateLeaderBoards>(`/users/current/leaderboards`);

export async function loadSummary(range: WakaTime.KNOWN_RANGE) {
  const response = await getSummary(range);
  if (!response.ok) throw new Error(response.error);
  if (!Array.isArray(response.result.data) || !Number.isFinite(response.result.cumulative_total?.seconds)) {
    throw new Error("WakaTime returned an invalid summary. Check your API base URL.");
  }
  return response.result;
}
