import { AsyncLocalStorage } from "node:async_hooks";
import { authorize, client, personalApiKey, SIGN_IN_REQUIRED } from "./auth";

const backgroundRequest = new AsyncLocalStorage<true>();

export function withExistingGraphOSSignIn<T>(read: () => Promise<T>): Promise<T> {
  return backgroundRequest.run(true, read);
}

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

export const UNCONFIRMED_WRITE = "GraphOS didn't confirm the change. Refresh the list before trying again.";

async function request<T>(body: string, mode: "read" | "write"): Promise<T | undefined> {
  const write = mode === "write";
  const background = backgroundRequest.getStore() === true;
  if (write && background) throw new Error("Raycast AI cannot save changes to GraphOS.");
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...CLIENT_HEADERS,
      ...(personalApiKey
        ? { "x-api-key": personalApiKey }
        : { authorization: `Bearer ${await authorize(!background && !write)}` }),
    },
    body,
    ...(background || write ? { redirect: "error", signal: AbortSignal.timeout(12_000) } : {}),
  }).catch((error: unknown) => {
    if (write) throw new Error(UNCONFIRMED_WRITE);
    if (background) throw new Error("Could not reach the GraphOS Platform API.");
    throw error;
  });

  if (response.status === 401) {
    return undefined;
  }

  const result = (await response.json().catch(() => null)) as GraphQLResponse<T> | null;
  const { data, errors } = result ?? {};
  if (errors?.some(({ extensions }) => extensions?.code && AUTH_ERRORS.has(extensions.code))) {
    return undefined;
  }
  if (write && (errors?.length || !response.ok || !data)) throw new Error(UNCONFIRMED_WRITE);
  if (background && (errors?.length || !response.ok)) {
    const denied =
      response.status === 403 ||
      errors?.some(({ extensions }) => /^(FORBIDDEN|ACCESS_DENIED|PERMISSION_DENIED)$/.test(extensions?.code ?? ""));
    throw new Error(
      denied
        ? "You do not have permission to read this data in GraphOS."
        : "GraphOS could not load this data. Try the same request in Explore Graphs for details.",
    );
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

function checkApiKey() {
  if (personalApiKey?.startsWith("service:")) {
    throw new PreferenceError(GRAPH_API_KEY_ERROR);
  }

  // Reject pasted text before fetch can include the key in a header validation error.
  if (personalApiKey && /[^\x21-\x7e]/.test(personalApiKey)) {
    throw new PreferenceError("In extension preferences, paste only your Personal API key.");
  }
}

export async function mutatePlatformApi<T>(mutation: string, variables: Record<string, unknown>): Promise<T> {
  checkApiKey();
  const data = await request<T>(JSON.stringify({ query: mutation, variables }), "write");
  if (data === undefined) throw new Error("GraphOS rejected the change. Check your sign-in before trying again.");
  return data;
}

export async function queryPlatformApi<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  checkApiKey();
  const body = JSON.stringify({ query, variables });
  const data = await request<T>(body, "read");
  if (data !== undefined) {
    return data;
  }
  if (personalApiKey) {
    throw new PreferenceError("GraphOS rejected your Personal API key. Check it in extension preferences.");
  }

  if (backgroundRequest.getStore()) throw new Error(SIGN_IN_REQUIRED);

  await client.removeTokens();
  const retry = await request<T>(body, "read");
  if (retry === undefined) {
    throw new Error("GraphOS didn't accept your credentials after signing in again.");
  }
  return retry;
}
