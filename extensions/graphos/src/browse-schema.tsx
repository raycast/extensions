import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { queryPlatformApi } from "./platform-api";
import { indexSchema, searchSchema, type SchemaIndex, type SchemaItem } from "./schema-reference";
import { usePlatformList } from "./use-platform-list";

const PUBLISHED_SCHEMA = /* GraphQL */ `
  query PublishedSchema($graphRef: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        permissions {
          canQuerySchemas
        }
        latestPublication {
          schema {
            hash
            document
          }
        }
      }
    }
  }
`;

type VariantResult =
  | {
      __typename: "GraphVariant";
      permissions: { canQuerySchemas: boolean };
      latestPublication: { schema: { hash: string; document: string } } | null;
    }
  | { __typename: "InvalidRefFormat"; message: string }
  | null;

function createSchemaLoader() {
  let cached: { hash: string; index: SchemaIndex } | undefined;
  return async (graphRef: string) => {
    const { variant } = await queryPlatformApi<{ variant: VariantResult }>(PUBLISHED_SCHEMA, { graphRef });
    if (!variant) throw new Error(`Can't find or access ${graphRef}.`);
    if (variant.__typename === "InvalidRefFormat") throw new Error(variant.message);
    if (!variant.permissions.canQuerySchemas) {
      throw new Error(`You don't have permission to read the schema for ${graphRef}.`);
    }
    if (!variant.latestPublication) return null;

    const { hash, document } = variant.latestPublication.schema;
    if (cached?.hash !== hash) cached = { hash, index: indexSchema(document) };
    return cached.index;
  };
}

export function BrowseSchema({ graphRef }: { graphRef: string }) {
  const load = useMemo(createSchemaLoader, []);
  const { data, isLoading, errorView, revalidate } = usePlatformList(load, [graphRef], "Couldn't load schema");
  if (errorView) return errorView;
  const refresh = (
    <Action
      title="Refresh Schema"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => revalidate()}
    />
  );
  if (!data) {
    return (
      <List navigationTitle={graphRef} isLoading={isLoading}>
        {data === null && (
          <List.EmptyView
            title="No published schema"
            description={graphRef}
            icon={Icon.Book}
            actions={<ActionPanel>{refresh}</ActionPanel>}
          />
        )}
      </List>
    );
  }
  return <SchemaList index={data} title={graphRef} refresh={refresh} isLoading={isLoading} />;
}

const PAGE_SIZE = 50;

type SchemaListProps = {
  index: SchemaIndex;
  title: string;
  typeName?: string;
  refresh?: React.ReactNode;
  isLoading?: boolean;
};

function SchemaList({ index, title, typeName, refresh, isLoading }: SchemaListProps) {
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const sections = useMemo(() => searchSchema(index, search, typeName), [index, search, typeName]);
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  let remaining = limit;
  return (
    <List
      navigationTitle={title}
      isLoading={isLoading}
      isShowingDetail={total > 0}
      searchBarPlaceholder={typeName ? `Search ${typeName}` : "Search types or fields, e.g. Product.price"}
      onSearchTextChange={(text) => {
        setSearch(text);
        setLimit(PAGE_SIZE);
      }}
      pagination={{ pageSize: PAGE_SIZE, hasMore: limit < total, onLoadMore: () => setLimit((n) => n + PAGE_SIZE) }}
    >
      <List.EmptyView
        title="No matching types or fields"
        actions={refresh ? <ActionPanel>{refresh}</ActionPanel> : undefined}
      />
      {sections.map(({ title, items }) => {
        const visible = items.slice(0, remaining);
        remaining -= visible.length;
        if (!visible.length) return null;
        return (
          <List.Section key={title} title={title}>
            {visible.map((item) => (
              <SchemaRow key={item.coordinate} item={item} index={index} refresh={refresh} />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function SchemaRow({ item, index, refresh }: Pick<SchemaListProps, "index" | "refresh"> & { item: SchemaItem }) {
  const { coordinate, target, deprecationReason } = item;
  const isField = coordinate.includes(".");
  const canOpen = target && index.byType.get(target)?.length;
  return (
    <List.Item
      id={coordinate}
      title={coordinate}
      icon={deprecationReason != null ? Icon.ExclamationMark : isField ? Icon.Code : Icon.Box}
      detail={<List.Item.Detail markdown={itemMarkdown(item)} />}
      actions={
        <ActionPanel>
          {canOpen ? (
            <Action.Push
              title={`View ${target}`}
              icon={Icon.Book}
              target={<SchemaList index={index} title={target} typeName={target} />}
            />
          ) : null}
          <Action.CopyToClipboard
            title={isField ? "Copy Field Coordinate" : "Copy Type Name"}
            content={coordinate}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          {refresh}
        </ActionPanel>
      }
    />
  );
}

function itemMarkdown({ signature, description, deprecationReason }: SchemaItem) {
  const escape = (text: string) => text.replace(/[\\`*_{}[\]()<>#+.!|~-]/g, "\\$&");
  const parts = [
    signature
      .split("\n")
      .map((line) => `    ${line}`)
      .join("\n"),
  ];
  if (deprecationReason != null) parts.push(`**Deprecated** ${escape(deprecationReason)}`);
  if (description) parts.push(escape(description));
  return parts.join("\n\n");
}
