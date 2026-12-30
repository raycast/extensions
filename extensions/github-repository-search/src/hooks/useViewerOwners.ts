import { useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { type CacheScope, type GitHubConnection, cacheScope, githubGraphQL } from "@/lib/github";

const VIEWER_OWNERS_QUERY = `
query ViewerOwners {
  viewer {
    login
    organizations(first: 100) {
      nodes {
        login
      }
    }
  }
}`;

interface ViewerOwnersResponse {
  viewer: { login: string; organizations: { nodes: { login: string }[] } };
}

async function fetchViewerOwners(connection: GitHubConnection) {
  const { viewer } = await githubGraphQL<ViewerOwnersResponse>(VIEWER_OWNERS_QUERY, {}, connection);
  return {
    login: viewer.login,
    organizations: viewer.organizations.nodes.map((org) => org.login).sort((a, b) => a.localeCompare(b)),
  };
}

/** The signed-in user and their organizations, for the Owner filter. Fetched only once `enabled`. */
export function useViewerOwners(connection: GitHubConnection, enabled: boolean) {
  const scope = useMemo(() => cacheScope(connection), [connection]);
  // The token stays out of the args: they become the on-disk cache key. `scope` keys it per account.
  return useCachedPromise(
    ({ baseUrl }: CacheScope) => fetchViewerOwners({ token: connection.token, baseUrl }),
    [scope],
    {
      execute: enabled,
      onError: () => {},
    },
  );
}
