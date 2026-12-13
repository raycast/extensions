import { logger } from "@chrismessina/raycast-logger";
import { useMemo, useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import type { SearchRepositoriesResponse } from "@/types";
import { errorMessage } from "@/lib/failure";
import {
  type CacheScope,
  type GitHubConnection,
  GitHubError,
  type GitHubErrorKind,
  cacheScope,
  githubGraphQL,
} from "@/lib/github";

const SEARCH_REPOSITORIES_QUERY = `
query SearchRepositories($searchText: String!) {
  search(query: $searchText, type: REPOSITORY, first: 50) {
    repositoryCount
    nodes {
      ... on Repository {
        id
        nameWithOwner
        owner {
          avatarUrl(size: 64)
        }
        viewerHasStarred
        isFork
        stargazerCount
        primaryLanguage {
          name
        }
        updatedAt
        url
        hasIssuesEnabled
        hasWikiEnabled
        hasProjectsEnabled
        releases {
          totalCount
        }
      }
    }
  }
}`;

export type RepositorySearchResult = SearchRepositoriesResponse["search"] & { query: string };

/** A failed search, tagged with the query it was for so a stale failure is never shown for a newer query. */
export class SearchFailure extends Error {
  readonly kind: GitHubErrorKind;

  constructor(
    readonly query: string,
    cause: unknown,
  ) {
    super(errorMessage(cause));
    this.name = "SearchFailure";
    this.kind = cause instanceof GitHubError ? cause.kind : "other";
  }
}

async function searchRepositories(
  query: string,
  connection: GitHubConnection,
  signal?: AbortSignal,
): Promise<RepositorySearchResult> {
  logger.log("Searching repositories", { query });
  try {
    const { search } = await githubGraphQL<SearchRepositoriesResponse>(
      SEARCH_REPOSITORIES_QUERY,
      { searchText: query },
      connection,
      signal,
    );
    logger.log("Search results", { query, total: search.repositoryCount, shown: search.nodes.length });
    return { ...search, query };
  } catch (error) {
    // usePromise ignores errors named AbortError: keep it intact.
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw new SearchFailure(query, error);
  }
}

/**
 * `query` is the full GitHub search query. Only results and failures for that query are returned:
 * `useCachedPromise` flips `isLoading` in an effect after `query` changes, so for one render the
 * previous outcome is still there and the hook reports "not loading".
 */
export function useRepositories(query: string, connection: GitHubConnection) {
  const abortable = useRef<AbortController>(null);
  const scope = useMemo(() => cacheScope(connection), [connection]);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    // The token stays out of the args: they become the on-disk cache key. `scope` keys it per account.
    (q: string, { baseUrl }: CacheScope) =>
      searchRepositories(q, { token: connection.token, baseUrl }, abortable.current?.signal),
    [query, scope],
    {
      execute: query.length > 0 && Boolean(connection.token),
      abortable,
      onError: () => {},
    },
  );

  const failure = error instanceof SearchFailure && error.query === query ? error : undefined;
  const current = data?.query === query ? data : undefined;
  const isPending = query.length > 0 && !current && !failure;

  return { current, failure, isLoading: isLoading || isPending, revalidate };
}
