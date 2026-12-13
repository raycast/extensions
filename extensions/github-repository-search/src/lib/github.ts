import { logger, redactString } from "@chrismessina/raycast-logger";
import { createHash } from "node:crypto";

export interface GitHubConnection {
  token: string;
  baseUrl?: string;
}

/**
 * What a cached response is keyed on: the host, plus a short hash that tells accounts apart without
 * putting the token itself into the on-disk cache key.
 */
export interface CacheScope {
  baseUrl?: string;
  account: string;
}

export function cacheScope({ token, baseUrl }: GitHubConnection): CacheScope {
  return { baseUrl, account: createHash("sha256").update(token).digest("hex").slice(0, 16) };
}

export type GitHubErrorKind = "unauthorized" | "rate-limited" | "other";

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly kind: GitHubErrorKind,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

const GHES_REST_SUFFIX = /\/api\/v3\/?$/;

// Same rule as @octokit/graphql: a GitHub Enterprise REST base URL (…/api/v3) maps to …/api/graphql.
function graphqlEndpoint(baseUrl?: string) {
  if (!baseUrl) {
    return "https://api.github.com/graphql";
  }
  return GHES_REST_SUFFIX.test(baseUrl)
    ? baseUrl.replace(GHES_REST_SUFFIX, "/api/graphql")
    : `${baseUrl.replace(/\/$/, "")}/graphql`;
}

/** The web origin for the GitHub host, or undefined when the Base URL preference is not a valid URL. */
export function githubWebUrl(baseUrl?: string): string | undefined {
  if (!baseUrl) {
    return "https://github.com";
  }
  return URL.canParse(baseUrl) ? new URL(baseUrl).origin : undefined;
}

export function repositorySearchUrl(query: string, baseUrl?: string): string | undefined {
  const origin = githubWebUrl(baseUrl);
  return origin && `${origin}/search?${new URLSearchParams({ q: query, type: "repositories" })}`;
}

function errorKind(status: number, message: string): GitHubErrorKind {
  if (status === 401) {
    return "unauthorized";
  }
  // GitHub also answers 403 for SAML SSO and missing scopes, so a 403 alone is not a rate limit.
  if (status === 429 || /rate limit/i.test(message)) {
    return "rate-limited";
  }
  return "other";
}

export async function githubGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
  { token, baseUrl }: GitHubConnection,
  signal?: AbortSignal,
): Promise<T> {
  const endpoint = graphqlEndpoint(baseUrl);
  logger.log("GitHub GraphQL request", { endpoint, variables });

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal,
  });

  const body = (await response.json().catch(() => undefined)) as
    { data?: T; errors?: { message: string }[]; message?: string } | undefined;

  const message = body?.errors?.map((error) => error.message).join("; ") || body?.message;
  if (!response.ok || body?.errors?.length || !body?.data) {
    const text = redactString(message || `GitHub responded with ${response.status} ${response.statusText}`);
    logger.error("GitHub GraphQL request failed", { status: response.status, message: text });
    throw new GitHubError(text, errorKind(response.status, text));
  }

  logger.log("GitHub GraphQL response", { endpoint, status: response.status });
  return body.data;
}
