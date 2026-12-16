import { apiFetch } from "../api";
import { endpoints, INCIDENTS_PAGE_SIZE } from "../constants";
import { IncidentsResponse } from "../interface";
import { describeIncident } from "../tool-data";

type Input = {
  /**
   * Which incidents to return. Use "unresolved" for ongoing or open incidents, including acknowledged ones,
   * "resolved" for past ones, and "all" for the most recent of both. Defaults to "all".
   */
  status?: "unresolved" | "resolved" | "all";
  /**
   * How many incidents to return, newest first, from 1 to 50. Defaults to 20.
   */
  limit?: number;
};

/**
 * Get incidents, newest first, with their status, cause and who acknowledged or resolved them.
 * An account can have thousands of incidents, so this returns the most recent ones.
 */
export default async function (input: Input) {
  const limit = Math.min(INCIDENTS_PAGE_SIZE, Math.max(1, Math.round(Number(input?.limit) || 20)));
  const resolved =
    input?.status === "unresolved" ? "&resolved=false" : input?.status === "resolved" ? "&resolved=true" : "";
  const result = await apiFetch<IncidentsResponse>(`${endpoints.incidents}?per_page=${limit}${resolved}`);

  return { incidents: result.data.map(describeIncident), has_more: !!result.pagination?.next };
}
