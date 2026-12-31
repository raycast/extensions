import { GRAPH_API_KEY_ERROR, PreferenceError, queryPlatformApi } from "./platform-api";

const SEARCH_GRAPHS = /* GraphQL */ `
  query SearchGraphs {
    me {
      __typename
      ... on User {
        memberships {
          account {
            id
            name
            graphs(includeDeleted: false) {
              id
              title
              variants {
                name
              }
            }
          }
        }
      }
    }
  }
`;

type Organization = {
  id: string;
  name: string;
  graphs: { id: string; title: string; variants: { name: string }[] }[];
};

type SearchGraphsData = {
  me: { __typename: "User"; memberships: { account: Organization }[] } | { __typename: string };
};

export async function fetchOrganizations() {
  const { me } = await queryPlatformApi<SearchGraphsData>(SEARCH_GRAPHS);
  if (!("memberships" in me)) {
    throw new PreferenceError(GRAPH_API_KEY_ERROR);
  }
  return me.memberships.map(({ account }) => ({
    ...account,
    variantCount: account.graphs.reduce((count, graph) => count + graph.variants.length, 0),
  }));
}
