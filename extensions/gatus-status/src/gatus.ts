import { Color, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";

import type { GatusEndpoint } from "./endpoint-status";
export { getStatus, type GatusEndpoint, type GatusResult } from "./endpoint-status";

export const statusColors = { DOWN: Color.Red, UNKNOWN: Color.SecondaryText, UP: Color.Green };

function isEndpoint(value: unknown): value is GatusEndpoint {
  return (
    typeof value === "object" &&
    value !== null &&
    "key" in value &&
    typeof value.key === "string" &&
    !!value.key &&
    value.key !== "." &&
    value.key !== ".." &&
    "name" in value &&
    typeof value.name === "string" &&
    (!("group" in value) || value.group == null || typeof value.group === "string") &&
    (!("results" in value) || value.results == null || Array.isArray(value.results))
  );
}

async function fetchGatus(url: string, authToken?: string) {
  const response = await fetch(url, {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) throw new Error("Check your Gatus bearer token.");
  if (!response.ok) throw new Error(`Gatus returned HTTP ${response.status}.`);
  return response;
}

export async function fetchStatuses(baseUrl: string, authToken?: string): Promise<GatusEndpoint[]> {
  const response = await fetchGatus(`${baseUrl}/api/v1/endpoints/statuses`, authToken);
  const endpoints = await response.json();
  if (!Array.isArray(endpoints) || !endpoints.every(isEndpoint)) throw new Error("Invalid Gatus response.");
  return endpoints;
}

export function useStatuses() {
  const { gatusUrl, authToken } = getPreferenceValues<Preferences>();
  const baseUrl = gatusUrl.replace(/\/+$/, "");
  const request = usePromise(fetchStatuses, [baseUrl, authToken], { onError: () => {} });
  return { baseUrl, authToken, ...request };
}

async function fetchMetric(url: string, authToken?: string) {
  try {
    const response = await fetchGatus(url, authToken);
    const text = (await response.text()).trim();
    const value = Number(text);
    return text && Number.isFinite(value) && value >= 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchMetrics(baseUrl: string, key: string, period: string, authToken?: string) {
  const url = `${baseUrl}/api/v1/endpoints/${encodeURIComponent(key)}`;
  const [uptime, responseTime] = await Promise.all([
    fetchMetric(`${url}/uptimes/${period}`, authToken),
    fetchMetric(`${url}/response-times/${period}`, authToken),
  ]);
  return { uptime: uptime !== undefined && uptime <= 1 ? uptime : undefined, responseTime };
}
