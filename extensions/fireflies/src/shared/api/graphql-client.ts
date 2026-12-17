import { getFirefliesAccessToken } from "@/shared/auth/oauth";
import { getFirefliesConfig } from "@/shared/config/env";

export interface GraphQLErrorItem {
  message: string;
  extensions?: {
    code?: string;
    [key: string]: unknown;
  };
}

interface GraphQLResponse<TData> {
  data?: TData;
  errors?: GraphQLErrorItem[];
}

export class FirefliesApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly graphqlErrors?: GraphQLErrorItem[];

  constructor(
    message: string,
    options?: {
      status?: number;
      code?: string;
      graphqlErrors?: GraphQLErrorItem[];
    },
  ) {
    super(message);
    this.name = "FirefliesApiError";
    this.status = options?.status;
    this.code = options?.code;
    this.graphqlErrors = options?.graphqlErrors;
  }
}

export interface GraphQLRequestOptions {
  apiBaseUrl?: string;
  accessToken?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export async function graphqlRequest<TData, TVariables extends Record<string, unknown> = Record<string, unknown>>(
  query: string,
  variables?: TVariables,
  options?: GraphQLRequestOptions,
): Promise<TData> {
  const apiBaseUrl = options?.apiBaseUrl ?? getFirefliesConfig().apiBaseUrl;
  const accessToken = options?.accessToken ?? getFirefliesAccessToken();
  const fetchFn = options?.fetchImpl ?? fetch;

  const response = await fetchFn(apiBaseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ query, variables }),
    signal: options?.signal,
  });

  let payload: GraphQLResponse<TData> | null = null;
  try {
    payload = (await response.json()) as GraphQLResponse<TData>;
  } catch {
    payload = null;
  }

  if (payload?.errors && payload.errors.length > 0) {
    const first = payload.errors[0];
    throw new FirefliesApiError(first.message || `Fireflies GraphQL error (${response.status})`, {
      status: response.status,
      code: first.extensions?.code,
      graphqlErrors: payload.errors,
    });
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new FirefliesApiError("Your Fireflies session expired. Re-authenticate in Raycast.", {
        status: 401,
        code: "UNAUTHENTICATED",
      });
    }
    if (response.status === 429) {
      throw new FirefliesApiError("Fireflies API rate limit reached. Try again in a moment.", {
        status: 429,
        code: "RATE_LIMITED",
      });
    }
    throw new FirefliesApiError(`Fireflies API request failed (${response.status}).`, {
      status: response.status,
    });
  }

  if (!payload || payload.data === undefined) {
    throw new FirefliesApiError("Fireflies API returned an empty response.");
  }

  return payload.data;
}
