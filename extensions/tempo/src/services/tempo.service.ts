import { getPreferenceValues } from "@raycast/api";

interface Preferences {
  tempoApiToken: string;
}

interface TempoPage<T> {
  results: T[];
  metadata: {
    offset: number;
    limit: number;
    next?: string;
  };
}

// Helper function to make authenticated API calls to Tempo
export async function fetchFromTempoAPI(endpoint: string, options: RequestInit = {}) {
  const { tempoApiToken } = getPreferenceValues<Preferences>();

  const response = await fetch(`https://api.tempo.io/4${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${tempoApiToken}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Tempo API error: ${response.status} - ${errorText}`);
  }

  // Don't try to parse JSON for empty responses (like DELETE)
  const contentType = response.headers.get("content-type");
  if (contentType && contentType.includes("application/json")) {
    return response.json();
  }

  return null;
}

// Helper function to fetch every page of a paginated Tempo endpoint
export async function fetchAllFromTempoAPI<T>(endpoint: string): Promise<T[]> {
  const results: T[] = [];
  let offset = 0;
  let page: TempoPage<T>;

  do {
    page = (await fetchFromTempoAPI(`${endpoint}?offset=${offset}&limit=1000`, {
      signal: AbortSignal.timeout(10_000),
    })) as TempoPage<T>;
    results.push(...page.results);
    offset = page.metadata.offset + page.metadata.limit;
  } while (page.metadata.next);

  return results;
}
