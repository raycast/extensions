import { Action, ActionPanel, Alert, Icon, List, confirmAlert } from "@raycast/api";
import { ErrorView } from "./error-view";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, call, faviconUrl } from "./lib";

type Item = { id: string; url?: string; title?: string; name?: string; folder?: string | null; path?: string };

export default function Command() {
  const [query, setQuery] = useState("");
  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (q: string) => (await call<{ items: Item[] }>("bookmarks.search", { query: q, limit: 100 })).items,
    [query],
    { keepPreviousData: true },
  );
  if (error && !data)
    return (
      <List>
        <ErrorView error={error} retry={revalidate} />
      </List>
    );

  return (
    <List isLoading={isLoading} onSearchTextChange={setQuery} throttle searchBarPlaceholder="Search bookmarks">
      {(data ?? []).map((b) => (
        <List.Item
          key={b.id}
          icon={b.url ? faviconUrl(b.url) : Icon.Folder}
          title={b.title || b.name || b.url || b.id}
          subtitle={b.url}
          accessories={b.path || b.folder ? [{ text: b.path ?? b.folder ?? "" }] : []}
          actions={
            <ActionPanel>
              {b.url && <Action.OpenInBrowser url={b.url} />}
              {b.url && <Action.CopyToClipboard title="Copy URL" content={b.url} />}
              <Action
                title="Remove Bookmark"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: "Remove this bookmark?",
                      message: "This cannot be undone.",
                      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                    })
                  )
                    act("Remove bookmark", () => call("bookmarks.remove", { ids: [b.id] }), revalidate);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
