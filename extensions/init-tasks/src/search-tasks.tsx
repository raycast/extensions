import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { request, SearchHit, profile, Todo } from "./api";
import { WEB_URL } from "./actions";
import { TaskActions } from "./components/TaskItem";
import { Row } from "./data";

type SearchResult = { data: SearchHit[] };

const ICONS: Record<SearchHit["kind"], Icon> = {
  todo: Icon.Circle,
  container: Icon.Folder,
  note: Icon.Document,
  inbox: Icon.Tray,
  attachment: Icon.Paperclip,
};

const SEGMENT: Record<SearchHit["kind"], string> = {
  todo: "t",
  container: "d",
  note: "n",
  inbox: "c",
  attachment: "a",
};

export default function Command() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isLoading, revalidate } = useCachedPromise(
    async (q: string) => {
      if (q.trim().length < 2) return [];
      const result = await request<SearchResult>("GET", "/search", {
        query: { q: q.trim(), limit: "50", profile: profile() },
      });
      return result.data;
    },
    [query],
    { keepPreviousData: true },
  );

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      onSelectionChange={setSelected}
      throttle
      searchBarPlaceholder="Search tasks, projects and notes"
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={query.trim().length < 2 ? "Search init.Tasks" : "No matches"}
        description={query.trim().length < 2 ? "Type at least two letters" : undefined}
      />
      {(data ?? []).map((hit) => (
        <List.Item
          key={`${hit.kind}-${hit.id}`}
          id={`${hit.kind}-${hit.id}`}
          title={hit.label}
          subtitle={hit.crumb ?? undefined}
          icon={ICONS[hit.kind]}
          accessories={hit.field !== "title" && hit.field !== "name" ? [{ tag: `in ${hit.field}` }] : []}
          actions={
            hit.kind === "todo" && selected === `todo-${hit.id}` ? (
              <TodoActions id={hit.id} onChange={revalidate} />
            ) : (
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open in App"
                  icon={Icon.AppWindow}
                  url={`${WEB_URL}/today/${SEGMENT[hit.kind]}/${encodeURIComponent(hit.id)}`}
                />
                <Action.CopyToClipboard title="Copy" content={hit.label} />
              </ActionPanel>
            )
          }
        />
      ))}
    </List>
  );
}

/** A search hit has no task fields, so the selected one's actions read the task first. */
function TodoActions({ id, onChange }: { id: string; onChange: () => void }) {
  const { data } = useCachedPromise(
    (todoId: string) => request<Todo>("GET", `/todos/${encodeURIComponent(todoId)}`),
    [id],
  );
  if (!data) {
    return (
      <ActionPanel>
        <Action.OpenInBrowser
          title="Open Task"
          icon={Icon.AppWindow}
          url={`${WEB_URL}/today/t/${encodeURIComponent(id)}`}
        />
      </ActionPanel>
    );
  }
  const row: Row = { key: id, todo: data };
  return <TaskActions row={row} onChange={onChange} />;
}
