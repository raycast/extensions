import { authorize, client, personalApiKey } from "./auth";

const ENDPOINT = "https://api.apollographql.com/api/graphql";

// The Platform API rejects requests without a client name and version.
const CLIENT_HEADERS = {
  "apollographql-client-name": "raycast-graphos",
  "apollographql-client-version": "1.0.0",
};

type GraphQLResponse<T> = {
  data?: T & { me?: unknown };
  errors?: { message: string; extensions?: { code?: string } }[];
};

// An error the user fixes in extension preferences, such as a malformed Personal API key.
export class PreferenceError extends Error {}

export const GRAPH_API_KEY_ERROR = "Graph API keys aren't supported. Use a Personal API key or sign in with GraphOS.";

const AUTH_ERRORS = new Set(["AUTH_ERROR", "UNAUTHENTICATED", "INVALID_API_KEY", "API_KEY_MISSING_OR_INVALID"]);

async function request<T>(body: string): Promise<T | undefined> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...CLIENT_HEADERS,
      ...(personalApiKey ? { "x-api-key": personalApiKey } : { authorization: `Bearer ${await authorize()}` }),
    },
    body,
  });

  if (response.status === 401) {
    return undefined;
  }

  const result = (await response.json().catch(() => null)) as GraphQLResponse<T> | null;
  const { data, errors } = result ?? {};
  if (errors?.some(({ extensions }) => extensions?.code && AUTH_ERRORS.has(extensions.code))) {
    return undefined;
  }
  if (errors?.length) {
    throw new Error(errors.map((error) => error.message).join("\n"));
  }
  if (!response.ok) {
    throw new Error(`GraphOS returned ${response.status} ${response.statusText}.`);
  }
  if (!data) {
    throw new Error("GraphOS returned an unexpected response.");
  }

  // GraphOS can also report a rejected credential as HTTP 200 with a null viewer.
  return data.me === null ? undefined : data;
}

export async function queryPlatformApi<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  if (personalApiKey?.startsWith("service:")) {
    throw new PreferenceError(GRAPH_API_KEY_ERROR);
  }

  // Reject pasted text before fetch can include the key in a header validation error.
  if (personalApiKey && /[^\x21-\x7e]/.test(personalApiKey)) {
    throw new PreferenceError("In extension preferences, paste only your Personal API key.");
  }

  const body = JSON.stringify({ query, variables });
  const data = await request<T>(body);
  if (data !== undefined) {
    return data;
  }
  if (personalApiKey) {
    throw new PreferenceError("GraphOS rejected your Personal API key. Check it in extension preferences.");
  }

  await client.removeTokens();
  const retry = await request<T>(body);
  if (retry === undefined) {
    throw new Error("GraphOS didn't accept your credentials after signing in again.");
  }
  return retry;
}
