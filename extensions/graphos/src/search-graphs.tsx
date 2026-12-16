import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise, withAccessToken } from "@raycast/utils";
import { authorize, client, personalApiKey } from "./auth";
import { queryPlatformApi } from "./platform-api";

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
  me: { __typename: "User"; memberships: { account: Organization }[] } | { __typename: string } | null;
};

async function fetchOrganizations(): Promise<Organization[]> {
  const { me } = await queryPlatformApi<SearchGraphsData>(SEARCH_GRAPHS);
  if (!me) {
    throw new Error("GraphOS didn't accept your credentials.");
  }
  if (!("memberships" in me)) {
    throw new Error(`Sign in as a user, not a ${me.__typename}. Graph API keys aren't supported.`);
  }
  return me.memberships.map(({ account }) => account);
}

function studioUrl(graphId: string, variant: string, page: "home" | "explorer"): string {
  return `https://studio.apollographql.com/graph/${encodeURIComponent(graphId)}/variant/${encodeURIComponent(variant)}/${page}`;
}

function SearchGraphs() {
  const { data, isLoading } = useCachedPromise(fetchOrganizations, [], {
    failureToastOptions: { title: "Couldn't load graphs" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search graphs and variants">
      <List.EmptyView icon={Icon.MagnifyingGlass} title="No graphs found" />
      {data?.map((organization) => (
        <List.Section key={organization.id} title={organization.name}>
          {organization.graphs.flatMap((graph) =>
            graph.variants.map((variant) => {
              const graphRef = `${graph.id}@${variant.name}`;
              return (
                <List.Item
                  key={graphRef}
                  icon={Icon.Layers}
                  title={graph.title}
                  subtitle={graphRef}
                  keywords={[graph.id, variant.name]}
                  accessories={[{ tag: variant.name }]}
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser title="Open in Studio" url={studioUrl(graph.id, variant.name, "home")} />
                      <Action.OpenInBrowser
                        title="Open in Explorer"
                        icon={Icon.Terminal}
                        url={studioUrl(graph.id, variant.name, "explorer")}
                      />
                      <Action.CopyToClipboard
                        title="Copy Graph Ref"
                        content={graphRef}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel>
                  }
                />
              );
            }),
          )}
        </List.Section>
      ))}
    </List>
  );
}

export default withAccessToken({ authorize, client, personalAccessToken: personalApiKey })(SearchGraphs);
