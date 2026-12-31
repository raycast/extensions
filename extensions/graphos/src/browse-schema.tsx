import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { Insights } from "./insights";
import { FieldSources } from "./variant-overview";
import { RunOperationForm, type RunTarget } from "./run-operation";
import { publishedSchema, studioUrl } from "./variant";
import { deprecatedFields, indexSchema, searchSchema, type SchemaIndex, type SchemaItem } from "./schema-reference";
import { usePlatformList } from "./use-platform-list";

function createSchemaLoader() {
  let cached: { hash: string; index: SchemaIndex } | undefined;
  return async (graphRef: string) => {
    const schema = await publishedSchema(graphRef);
    if (!schema) return null;
    const { hash, document, endpoint } = schema;
    if (cached?.hash !== hash) cached = { hash, index: indexSchema(document) };
    return { index: cached.index, runTarget: { graphRef, endpoint, explorerUrl: studioUrl(graphRef, "explorer") } };
  };
}

export function BrowseSchema({
  graphRef,
  coordinate,
  deprecatedOnly,
  navigationTitle,
}: {
  graphRef: string;
  coordinate?: string;
  deprecatedOnly?: boolean;
  navigationTitle?: string;
}) {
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
      <List navigationTitle={navigationTitle} isLoading={isLoading}>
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
  return (
    <SchemaList
      {...data}
      initialSearch={coordinate}
      deprecatedOnly={deprecatedOnly}
      title={navigationTitle}
      refresh={refresh}
      isLoading={isLoading}
    />
  );
}

const PAGE_SIZE = 50;

type SchemaListProps = {
  runTarget: RunTarget;
  index: SchemaIndex;
  title?: string;
  typeName?: string;
  initialSearch?: string;
  deprecatedOnly?: boolean;
  refresh?: React.ReactNode;
  isLoading?: boolean;
};

function SchemaList({
  index,
  runTarget,
  title,
  typeName,
  refresh,
  isLoading,
  deprecatedOnly,
  initialSearch = "",
}: SchemaListProps) {
  const [search, setSearch] = useState(initialSearch);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const sections = useMemo(() => {
    if (deprecatedOnly) return [{ title: "Deprecated Fields", items: deprecatedFields(index, search) }];
    const matches = searchSchema(index, search, typeName);
    if (!initialSearch || search !== initialSearch) return matches;
    const items = matches.flatMap((section) => section.items.filter((item) => item.coordinate === initialSearch));
    return [{ title: "Exact Matches", items }];
  }, [index, search, typeName, initialSearch, deprecatedOnly]);
  const total = sections.reduce((count, section) => count + section.items.length, 0);
  let remaining = limit;
  return (
    <List
      navigationTitle={title}
      isLoading={isLoading}
      isShowingDetail={total > 0}
      searchText={search}
      searchBarPlaceholder={
        deprecatedOnly
          ? "Search deprecated fields or reasons"
          : typeName
            ? `Search ${typeName}`
            : "Search types or fields, e.g. Product.price"
      }
      onSearchTextChange={(text) => {
        setSearch(text);
        setLimit(PAGE_SIZE);
      }}
      pagination={{ pageSize: PAGE_SIZE, hasMore: limit < total, onLoadMore: () => setLimit((n) => n + PAGE_SIZE) }}
    >
      <List.EmptyView
        title={
          deprecatedOnly
            ? search
              ? "No matching deprecated fields"
              : "No deprecated fields"
            : "No matching types or fields"
        }
        description={
          initialSearch && search === initialSearch
            ? "This item is no longer in the published schema. Clear the search to browse it."
            : undefined
        }
        actions={refresh ? <ActionPanel>{refresh}</ActionPanel> : undefined}
      />
      {sections.map(({ title: sectionTitle, items }) => {
        const visible = items.slice(0, remaining);
        remaining -= visible.length;
        if (!visible.length) return null;
        return (
          <List.Section key={sectionTitle} title={sectionTitle} subtitle={title ? undefined : runTarget.graphRef}>
            {visible.map((item) => (
              <SchemaRow runTarget={runTarget} key={item.coordinate} item={item} index={index} refresh={refresh} />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}

function SchemaRow({
  item,
  index,
  refresh,
  runTarget,
}: Pick<SchemaListProps, "index" | "refresh" | "runTarget"> & { item: SchemaItem }) {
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
              target={<SchemaList runTarget={runTarget} index={index} title={target} typeName={target} />}
            />
          ) : null}
          {item.starter && (
            <Action.Push
              title="Create Starter Operation"
              icon={Icon.Code}
              target={<RunOperationForm target={runTarget} starter={item.starter} />}
            />
          )}
          {item.kind && (
            <Action.Push
              title="View Field Usage"
              icon={Icon.BarChart}
              target={
                <Insights
                  graphRef={runTarget.graphRef}
                  report={{ type: "Field", field: { coordinate, kind: item.kind } }}
                />
              }
            />
          )}
          {item.kind === "OBJECT_FIELD" && (
            <Action.Push
              title="View Contributing Subgraphs"
              icon={Icon.Layers}
              target={<FieldSources graphRef={runTarget.graphRef} coordinate={coordinate} />}
            />
          )}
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
