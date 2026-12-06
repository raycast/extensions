import { Action, ActionPanel, List } from "@raycast/api";
import { useState } from "react";
import { glyph, objectIcon } from "./icons";
import { appUrl } from "./lib";
import { RecordItem, ask } from "./record-item";
import { StandardsObject, matchesObject, objectTitle, useObjects } from "./objects";
import { useRecents } from "./recents";
import { useRecordSearch } from "./use-record-search";

function NoResults({ query }: { query: string }) {
  if (!query) return <List.EmptyView icon={glyph("search")} title="Type to search" />;
  return (
    <List.EmptyView
      icon={glyph("search")}
      title="No results"
      description="Press Enter to ask the AI instead"
      actions={
        <ActionPanel>
          <Action title={`Ask AI: “${query}”`} icon={glyph("sparkles")} onAction={() => ask(query)} />
        </ActionPanel>
      }
    />
  );
}

function ObjectSearch({ object }: { object: StandardsObject }) {
  const [text, setText] = useState("");
  const { data, isLoading } = useRecordSearch(text, object.name);
  const query = text.trim();
  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setText}
      navigationTitle={objectTitle(object)}
      searchBarPlaceholder={`Search in ${objectTitle(object)}…`}
    >
      <NoResults query={query} />
      <List.Section title={objectTitle(object)}>
        {(data ?? []).map((r) => (
          <RecordItem
            key={r.recordId}
            icon={objectIcon(object.name, object)}
            record={{ ...r, objectLabel: object.label }}
            query={query}
          />
        ))}
      </List.Section>
    </List>
  );
}

function ObjectItem({ object }: { object: StandardsObject }) {
  return (
    <List.Item
      icon={objectIcon(object.name, object)}
      title={objectTitle(object)}
      accessories={[{ text: "⇥ filter" }]}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            icon={glyph("arrow-up-right")}
            title={`Open ${objectTitle(object)}`}
            url={appUrl(`/~/${object.name}`)}
          />
          <Action.Push
            title={`Search in ${objectTitle(object)}`}
            icon={glyph("search")}
            target={<ObjectSearch object={object} />}
            shortcut={{ modifiers: [], key: "tab" }}
          />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const [text, setText] = useState("");
  const query = text.trim();
  const objects = useObjects();
  const records = useRecordSearch(text);
  const [tab, setTab] = useState("all");
  const recents = useRecents();
  const matching = (objects.data ?? []).filter((o) => matchesObject(o, query));
  return (
    <List
      isLoading={objects.isLoading || records.isLoading}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search objects and records…"
      searchBarAccessory={
        <List.Dropdown tooltip="View" value={tab} onChange={setTab}>
          <List.Dropdown.Item title="All" value="all" icon={glyph("list")} />
          <List.Dropdown.Item title="Recents" value="recents" icon={glyph("clock")} />
        </List.Dropdown>
      }
    >
      {tab === "recents" && !query ? (
        <List.Section title="Recents">
          {recents.map((r) => (
            <RecordItem
              key={`${r.objectName}:${r.recordId}`}
              icon={objectIcon(
                r.objectName,
                objects.data?.find((o) => o.name === r.objectName),
              )}
              record={r}
              query=""
            />
          ))}
        </List.Section>
      ) : null}
      <NoResults query={tab === "recents" && !query ? (recents.length ? "-" : "") : query} />
      <List.Section title="Objects">
        {(tab === "recents" && !query ? [] : matching).map((o) => (
          <ObjectItem key={o.name} object={o} />
        ))}
      </List.Section>
      <List.Section title="Records">
        {(query ? (records.data ?? []) : []).map((r) => (
          <RecordItem
            key={`${r.objectName}:${r.recordId}`}
            icon={objectIcon(
              r.objectName,
              objects.data?.find((o) => o.name === r.objectName),
            )}
            record={r}
            query={query}
          />
        ))}
      </List.Section>
    </List>
  );
}
