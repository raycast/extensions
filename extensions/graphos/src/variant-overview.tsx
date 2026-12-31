import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { Kind, parse, type DirectiveNode } from "graphql/language";
import { codeBlock } from "./markdown";
import { usePlatformList } from "./use-platform-list";
import { queryVariant, studioUrl } from "./variant";

const OVERVIEW = /* GraphQL */ `
  query VariantOverview($graphRef: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        readme {
          content
        }
        federationVersion
        sourceVariant {
          name
        }
        contractFilterConfig {
          include
          exclude
        }
        persistedQueryList {
          name
          currentBuild {
            revision
            totalOperationsInList
          }
        }
        subgraphs(includeDeleted: false) {
          name
          revision
          updatedAt
        }
      }
    }
  }
`;
const SUBGRAPH_SCHEMA = /* GraphQL */ `
  query SubgraphSchema($graphRef: ID!, $name: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        subgraph(name: $name) {
          activePartialSchema {
            sdl
          }
        }
      }
    }
  }
`;
const FIELD_SOURCES = /* GraphQL */ `
  query FieldSources($graphRef: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        latestPublication {
          compositionResult {
            supergraphSdl
          }
        }
      }
    }
  }
`;

type Overview = {
  readme: { content: string };
  federationVersion: string | null;
  sourceVariant: { name: string } | null;
  contractFilterConfig: { include: string[]; exclude: string[] } | null;
  persistedQueryList: { name: string; currentBuild: { revision: number; totalOperationsInList: number } } | null;
  subgraphs: { name: string; revision: string; updatedAt: string }[] | null;
};

function loadOverview(graphRef: string) {
  return queryVariant<Overview>(OVERVIEW, graphRef);
}

function OverviewMetadata({ info }: { info: Overview }) {
  const contract = info.contractFilterConfig;
  const list = info.persistedQueryList;
  const Metadata = List.Item.Detail.Metadata;
  return (
    <Metadata>
      <Metadata.Label
        title="Federation"
        text={info.federationVersion ?? (info.subgraphs ? "Version unavailable" : "Not federated")}
      />
      {info.subgraphs && <Metadata.Label title="Active subgraphs" text={String(info.subgraphs.length)} />}
      {contract && (
        <>
          <Metadata.Separator />
          <Metadata.Label title="Contract source" text={info.sourceVariant?.name ?? "Unavailable"} />
          <Metadata.Label title="Included tags" text={contract.include.join(", ") || "None"} />
          <Metadata.Label title="Excluded tags" text={contract.exclude.join(", ") || "None"} />
        </>
      )}
      <Metadata.Separator />
      <Metadata.Label title="Persisted query list" text={list?.name ?? "None linked"} />
      {list && (
        <>
          <Metadata.Label title="Revision" text={String(list.currentBuild.revision)} />
          <Metadata.Label title="Operations" text={list.currentBuild.totalOperationsInList.toLocaleString()} />
        </>
      )}
    </Metadata>
  );
}

export function VariantOverview({ graphRef }: { graphRef: string }) {
  const { data, isLoading, errorView, revalidate } = usePlatformList(
    loadOverview,
    [graphRef],
    "Couldn't load variant details",
  );
  if (errorView) return errorView;
  if (!data) return <List isLoading />;
  const actions = (
    <ActionPanel>
      <Action.OpenInBrowser title="Open in Studio" url={studioUrl(graphRef)} />
      <Action title="Refresh Details" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
    </ActionPanel>
  );
  return (
    <List
      navigationTitle={graphRef}
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Search variant details and subgraphs"
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No matching details or subgraphs"
        description="Try a subgraph name, README, or federation."
      />
      <List.Item
        title="Overview"
        keywords={["contract", "federation", "persisted queries"]}
        icon={Icon.Info}
        detail={<List.Item.Detail metadata={<OverviewMetadata info={data} />} />}
        actions={actions}
      />
      <List.Item
        title="README"
        icon={Icon.Book}
        detail={
          <List.Item.Detail
            markdown={data.readme.content ? codeBlock(data.readme.content) : "No README for this variant."}
          />
        }
        actions={actions}
      />
      <List.Section title="Active Subgraphs" subtitle={data.subgraphs?.length.toString()}>
        {data.subgraphs?.map((s) => (
          <List.Item
            key={s.name}
            title={s.name}
            icon={Icon.Layers}
            detail={
              <List.Item.Detail
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Subgraph" text={s.name} />
                    <List.Item.Detail.Metadata.Label title="Revision" text={s.revision} />
                    <List.Item.Detail.Metadata.Label title="Updated" text={new Date(s.updatedAt).toLocaleString()} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Subgraph Schema"
                  icon={Icon.Code}
                  target={<SubgraphSchema graphRef={graphRef} name={s.name} />}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

async function loadSubgraph(graphRef: string, name: string) {
  const { subgraph } = await queryVariant<{ subgraph: { activePartialSchema: { sdl: string } } | null }>(
    SUBGRAPH_SCHEMA,
    graphRef,
    { name },
  );
  if (!subgraph) throw new Error("This subgraph is unavailable.");
  return subgraph.activePartialSchema.sdl;
}

function SubgraphSchema({ graphRef, name }: { graphRef: string; name: string }) {
  const { data, isLoading, errorView } = usePlatformList(
    loadSubgraph,
    [graphRef, name],
    "Couldn't load subgraph schema",
  );
  if (errorView) return errorView;
  const limit = 12000;
  return (
    <Detail
      navigationTitle={name}
      isLoading={isLoading}
      markdown={
        data
          ? (data.length > limit ? "Preview truncated. Copy the schema to see the full document.\n\n" : "") +
            codeBlock(data.slice(0, limit), "graphql")
          : ""
      }
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Subgraph Schema" content={data} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

function argument(directive: DirectiveNode, name: string) {
  const value = directive.arguments?.find((a) => a.name.value === name)?.value;
  if (value?.kind === Kind.ENUM || value?.kind === Kind.STRING || value?.kind === Kind.BOOLEAN) return value.value;
}

// Only link explicit join metadata. A matching field name alone can be an external reference.
function fieldSources(sdl: string, coordinate: string) {
  const { definitions } = parse(sdl, { noLocation: true });
  const [parent, field] = coordinate.split(".");
  const graphs = new Map<string, string>();
  for (const def of definitions) {
    if (def.kind !== Kind.ENUM_TYPE_DEFINITION || def.name.value !== "join__Graph") continue;
    for (const value of def.values ?? []) {
      const directive = value.directives?.find((d) => d.name.value === "join__graph");
      const name = directive && argument(directive, "name");
      if (typeof name === "string") graphs.set(value.name.value, name);
    }
  }
  const sources = new Set<string>();
  for (const def of definitions) {
    if (
      (def.kind !== Kind.OBJECT_TYPE_DEFINITION && def.kind !== Kind.INTERFACE_TYPE_DEFINITION) ||
      def.name.value !== parent
    )
      continue;
    const member = def.fields?.find((f) => f.name.value === field);
    if (!member) continue;
    const directives = member.directives?.filter((d) => d.name.value === "join__field") ?? [];
    const owners = directives.length
      ? directives
      : (def.directives?.filter((d) => d.name.value === "join__type") ?? []);
    for (const directive of owners) {
      if (argument(directive, "external") || argument(directive, "usedOverridden")) continue;
      const graph = argument(directive, "graph");
      const name = typeof graph === "string" && graphs.get(graph);
      if (name) sources.add(name);
    }
  }
  return [...sources];
}

async function loadSources(graphRef: string, coordinate: string) {
  const { latestPublication } = await queryVariant<{
    latestPublication: { compositionResult: { supergraphSdl: string | null } | null } | null;
  }>(FIELD_SOURCES, graphRef);
  const sdl = latestPublication?.compositionResult?.supergraphSdl;
  return sdl ? fieldSources(sdl, coordinate) : [];
}

export function FieldSources({ graphRef, coordinate }: { graphRef: string; coordinate: string }) {
  const { data, isLoading, errorView } = usePlatformList(
    loadSources,
    [graphRef, coordinate],
    "Couldn't load field subgraphs",
  );
  if (errorView) return errorView;
  return (
    <List navigationTitle={coordinate} isLoading={isLoading}>
      {data && <List.EmptyView title={data.length ? "No matching subgraphs" : "No verified subgraph information"} />}
      {data?.map((name) => (
        <List.Item
          key={name}
          title={name}
          icon={Icon.Layers}
          actions={
            <ActionPanel>
              <Action.Push title="View Subgraph Schema" target={<SubgraphSchema graphRef={graphRef} name={name} />} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
