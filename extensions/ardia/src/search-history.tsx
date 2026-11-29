import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, call, faviconUrl, host } from "./lib";

type Item = { id: string; url: string; title: string; visits: number; lastVisit: number };

export default function Command() {
  const [query, setQuery] = useState("");
  const { data, isLoading, revalidate } = useCachedPromise(
    async (q: string) => (await call<{ items: Item[] }>("history.search", { query: q, limit: 100 })).items,
    [query],
    { keepPreviousData: true },
  );
  return (
    <List isLoading={isLoading} onSearchTextChange={setQuery} throttle searchBarPlaceholder="Search history">
      {(data ?? []).map((h) => (
        <List.Item
          key={h.id}
          icon={faviconUrl(h.url)}
          title={h.title || h.url}
          subtitle={host(h.url)}
          accessories={[{ text: `${h.visits}×` }, { date: new Date(h.lastVisit) }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={h.url} />
              <Action.CopyToClipboard title="Copy URL" content={h.url} />
              <Action
                title="Remove from History"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => act("Remove entry", () => call("history.remove", { ids: [h.id] }), revalidate)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
