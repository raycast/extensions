import { useFetch } from "@raycast/utils";
import { API_BASE_URL, CurrentUser, Space, apiHeaders, parseJsonResponse, parseSpacesResponse } from "./api";

export function useSpaces(apiToken: string) {
  return useFetch<Space[], Space[]>(`${API_BASE_URL}/workspaces`, {
    headers: apiHeaders(apiToken),
    parseResponse: parseSpacesResponse,
    initialData: [],
    keepPreviousData: true,
  });
}

export function useCurrentUser(apiToken: string) {
  return useFetch<CurrentUser>(`${API_BASE_URL}/users/me`, {
    headers: apiHeaders(apiToken),
    parseResponse: parseJsonResponse<CurrentUser>,
    keepPreviousData: true,
  });
}
