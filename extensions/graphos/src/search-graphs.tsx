import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { BrowseOperations } from "./browse-operations";
import { BrowseSchema } from "./browse-schema";
import { VariantHeadersAction } from "./headers";
import { GRAPH_API_KEY_ERROR, PreferenceError, queryPlatformApi } from "./platform-api";
import { usePlatformList } from "./use-platform-list";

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

async function fetchOrganizations(): Promise<Organization[]> {
  const { me } = await queryPlatformApi<SearchGraphsData>(SEARCH_GRAPHS);
  if (!("memberships" in me)) {
    throw new PreferenceError(GRAPH_API_KEY_ERROR);
  }
  return me.memberships.map(({ account }) => account);
}

function studioUrl(graphId: string, variant: string, page: "home" | "explorer"): string {
  return `https://studio.apollographql.com/graph/${encodeURIComponent(graphId)}/variant/${encodeURIComponent(variant)}/${page}`;
}

export default function SearchGraphs() {
  const { data, isLoading, errorView } = usePlatformList(fetchOrganizations, [], "Couldn't load graphs");
  if (errorView) {
    return errorView;
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search graphs and variants">
      <List.EmptyView icon={Icon.MagnifyingGlass} title="No graphs found" />
      {data?.map((organization) => (
        <List.Section key={organization.id} title={organization.name}>
          {organization.graphs.flatMap((graph) =>
            graph.variants.map((variant) => {
              const graphRef = `${graph.id}@${variant.name}`;
              const explorerUrl = studioUrl(graph.id, variant.name, "explorer");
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
                      <Action.OpenInBrowser title="Open in Explorer" icon={Icon.Terminal} url={explorerUrl} />
                      <Action.CopyToClipboard
                        title="Copy Graph Ref"
                        content={graphRef}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.Push
                        title="Browse Operations"
                        icon={Icon.Folder}
                        target={<BrowseOperations graphRef={graphRef} explorerUrl={explorerUrl} />}
                      />
                      <Action.Push
                        title="Browse Schema"
                        icon={Icon.Book}
                        target={<BrowseSchema graphRef={graphRef} />}
                      />
                      <VariantHeadersAction graphRef={graphRef} />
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
