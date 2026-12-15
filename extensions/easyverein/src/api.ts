import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { hashKey, needsRenewal, pickKey, renewedKeyValue } from "./shared/apiKey";

export interface SearchResult {
  type: string;
  id: number;
  title: string;
  subtitle: string;
  url: string;
  secondary_url: string | null;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function getBaseUrl(): string {
  return "https://easyverein.com";
}

const RENEWED_KEY = "apiKey:renewed";

function getConfiguredKey(): string {
  return getPreferenceValues<Preferences>().apiToken.trim();
}

/** Identifies the instance and API key for caches, with a short hash instead of the key itself. */
export function getAccountKey(): string {
  return `${getBaseUrl()}:${hashKey(getConfiguredKey())}`;
}

async function getApiKey(): Promise<string> {
  return pickKey(getConfiguredKey(), await LocalStorage.getItem<string>(RENEWED_KEY));
}

function headers(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}`, Accept: "application/json" };
}

let renewal: Promise<void> | undefined;

function renewKey(key: string): Promise<void> {
  renewal ??= (async () => {
    const response = await fetch(`${getBaseUrl()}/api/v3.0/refresh-token`, { headers: headers(key) });
    if (!response.ok) {
      return;
    }
    const { Bearer } = (await response.json()) as { Bearer?: string };
    if (Bearer && Bearer !== key) {
      await LocalStorage.setItem(RENEWED_KEY, renewedKeyValue(getConfiguredKey(), Bearer));
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      renewal = undefined;
    });
  return renewal;
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  await renewal;
  const key = await getApiKey();
  const response = await fetch(`${getBaseUrl()}${path}`, { headers: headers(key), signal });
  if (!response.ok) {
    throw new ApiError(response.status, `HTTP ${response.status}`);
  }
  if (needsRenewal(response.headers)) {
    await renewKey(key);
  }
  return (await response.json()) as T;
}

/** Searches the entities (members, invoices, …) of the organization. */
export async function searchEntities(
  query: string,
  typeKey: string | null,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const params = new URLSearchParams({ search: query });
  if (typeKey) {
    params.set("types", typeKey);
  }
  const data = await request<{ results: SearchResult[] }>(`/api/v3.0/command-menu-search?${params}`, signal);
  return data.results;
}

/** Fetches the short name of the organization, used in the member area URL. */
export async function fetchOrganizationShort(): Promise<string | null> {
  const data = await request<{ results: { short: string }[] }>(
    `/api/v3.0/organization/?query=${encodeURIComponent("{short}")}`,
  );
  return data.results[0]?.short ?? null;
}
