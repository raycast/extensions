import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  List,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import ArticleList from "./article-list";
import { createFeverClient } from "./fever";

async function fetchFeeds(preferences: Preferences) {
  const feeds = await createFeverClient(preferences).feeds();
  return feeds.sort((a, b) => a.title.localeCompare(b.title));
}

export default function Command() {
  const {
    data: feeds = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(fetchFeeds, [getPreferenceValues<Preferences>()], {
    failureToastOptions: { title: "Couldn’t Load Feeds" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter feeds">
      <List.EmptyView
        title={error ? "Couldn’t Load Feeds" : "No Feeds"}
        description={error?.message}
        actions={
          <ActionPanel>
            <Action
              title="Refresh Feeds"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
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
                icon={Icon.Document}
                target={<ArticleList feed={feed} />}
              />
              <Action
                title="Refresh Feeds"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
