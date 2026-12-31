import { useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import type { Repository, RepositoryReleasesResponse } from "@/types";
import { type CacheScope, type GitHubConnection, cacheScope, githubGraphQL } from "@/lib/github";

const REPOSITORY_RELEASES_QUERY = `
query RepositoryReleases($name: String!, $owner: String!) {
  repository (name: $name, owner: $owner) {
    ... on Repository {
      releases (first: 30, orderBy: {field: CREATED_AT, direction: DESC}) {
        nodes {
          id
          description
          name
          publishedAt
          createdAt
          tagName
          url
        }
      }
    }
  }
}`;

async function fetchReleases(nameWithOwner: string, connection: GitHubConnection) {
  const [owner, name] = nameWithOwner.split("/");
  if (!owner || !name) {
    throw new Error(`Invalid repository name: ${nameWithOwner}`);
  }
  const { repository } = await githubGraphQL<RepositoryReleasesResponse>(
    REPOSITORY_RELEASES_QUERY,
    { name, owner },
    connection,
  );
  return repository?.releases?.nodes ?? [];
}

export function useRepositoryReleases(repository: Repository, connection: GitHubConnection) {
  const scope = useMemo(() => cacheScope(connection), [connection]);
  // The token stays out of the args: they become the on-disk cache key. `scope` keys it per account.
  return useCachedPromise(
    (nameWithOwner: string, { baseUrl }: CacheScope) =>
      fetchReleases(nameWithOwner, { token: connection.token, baseUrl }),
    [repository.nameWithOwner, scope],
    {
      initialData: [],
      onError: () => {},
    },
  );
}
