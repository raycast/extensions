import { Action, ActionPanel, getPreferenceValues, List } from "@raycast/api";
import { useEffect, useState } from "react";
import ArticleList from "./article-list";
import { createFeverClient, type Preferences } from "./fever";

export default function Command() {
  const { baseUrl, username, feverPassword } =
    getPreferenceValues<Preferences>();
  const [feeds, setFeeds] = useState<{ id: number; title: string }[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const api = createFeverClient({ baseUrl, username, feverPassword });
        const result = await api.feeds();
        if (active)
          setFeeds(result.sort((a, b) => a.title.localeCompare(b.title)));
      } catch (failure) {
        if (active)
          setError(
            failure instanceof Error ? failure.message : String(failure),
          );
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [baseUrl, username, feverPassword, reload]);

  function refresh() {
    setError("");
    setLoading(true);
    setReload((count) => count + 1);
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter feeds">
      <List.EmptyView
        title={error ? "Couldn’t Load Feeds" : "No Feeds"}
        description={error || undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh Feeds" onAction={refresh} />
          </ActionPanel>
        }
      />
      {feeds.map((feed) => (
        <List.Item
          key={feed.id}
          title={feed.title || "Untitled Feed"}
          actions={
            <ActionPanel>
              <Action.Push
                title="Browse Articles"
                target={<ArticleList feed={feed} />}
              />
              <Action title="Refresh Feeds" onAction={refresh} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
