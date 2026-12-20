import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useState } from "react";
import { ExploreVariantActions } from "./explore-variant";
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

async function fetchOrganizations() {
  const { me } = await queryPlatformApi<SearchGraphsData>(SEARCH_GRAPHS);
  if (!("memberships" in me)) {
    throw new PreferenceError(GRAPH_API_KEY_ERROR);
  }
  return me.memberships.map(({ account }) => ({
    ...account,
    variantCount: account.graphs.reduce((count, graph) => count + graph.variants.length, 0),
  }));
}

export default function SearchGraphs() {
  const [organizationId, setOrganizationId] = useState("");
  const {
    data = [],
    isLoading,
    errorView,
    revalidate,
  } = usePlatformList(fetchOrganizations, [], "Couldn't load graphs");
  if (errorView) {
    return errorView;
  }

  const selected = data.find((org) => org.id === organizationId);
  const organizations = selected ? [selected] : data;
  const hasVariants = organizations.some((org) => org.variantCount > 0);
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search graphs and variants"
      searchBarAccessory={
        data.length > 1 ? (
          <List.Dropdown
            tooltip="Filter by Organization"
            value={selected?.id ?? ""}
            onChange={setOrganizationId}
            storeValue={false}
          >
            <List.Dropdown.Item title="All Organizations" value="" />
            <List.Dropdown.Section title="Organizations">
              {data.map((org) => (
                <List.Dropdown.Item key={org.id} value={org.id} title={`${org.name} (${org.variantCount})`} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {!isLoading && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={hasVariants ? "No matching variants" : "No variants available"}
          description={
            hasVariants
              ? "Try a graph name, variant, or graph ref."
              : "Check that your GraphOS account has access to a graph variant."
          }
          actions={
            <ActionPanel>
              {selected && (
                <Action title="Show All Organizations" icon={Icon.Layers} onAction={() => setOrganizationId("")} />
              )}
              <Action title="Refresh Graphs" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      )}
      {organizations.map((organization) => (
        <List.Section key={organization.id} title={organization.name}>
          {organization.graphs.flatMap((graph) =>
            graph.variants.map((variant) => {
              const graphRef = `${graph.id}@${variant.name}`;
              return (
                <List.Item
                  key={graphRef}
                  id={graphRef}
                  icon={{ source: Icon.Layers, tintColor: Color.SecondaryText }}
                  title={graph.title}
                  subtitle={graphRef}
                  keywords={[graph.id, variant.name, graphRef, organization.name]}
                  accessories={[{ tag: variant.name }]}
                  actions={<ExploreVariantActions graphRef={graphRef} variants={graph.variants} />}
                />
              );
            }),
          )}
        </List.Section>
      ))}
    </List>
  );
}
