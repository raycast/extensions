import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { usePromise, withCache } from "@raycast/utils";
import { bear } from "../connection";
import { browsePosts, WidgetActions } from "../widget-actions";

const metrics = [
  { filter: "published", title: "Published", action: "Browse Published Posts" },
  { filter: "draft", title: "Drafts", action: "Browse Drafts" },
  { filter: "scheduled", title: "Scheduled", action: "Browse Scheduled Posts" },
] as const;

// Root Search can restart the widget on every open. Only cache the three counts.
const loadCounts = withCache(
  async (preferences: Preferences) => {
    const api = bear(preferences);
    return Promise.all(
      metrics.map(async ({ filter }) => (await api.posts(1, filter)).count),
    );
  },
  { maxAge: 60_000 },
);

export default function BlogOverview() {
  const { data, error, isLoading, revalidate } = usePromise(
    loadCounts,
    [getPreferenceValues<Preferences>()],
    {
      onError: () => {},
    },
  );

  function refresh() {
    loadCounts.clearCache();
    return revalidate();
  }

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <WidgetActions error={error} onRefresh={refresh}>
          <Action
            title="Browse Posts"
            icon={Icon.List}
            onAction={() => browsePosts({ filter: "all" })}
          />
        </WidgetActions>
      }
    >
      <Widget.EmptyState title="Could Not Load Overview" />
      {data &&
        metrics.map(({ filter, title, action }, index) => (
          <Widget.Stats.Item
            key={filter}
            id={filter}
            title={title}
            value={data[index].toLocaleString()}
            actions={
              <ActionPanel>
                <Action
                  title={action}
                  icon={Icon.List}
                  onAction={() => browsePosts({ filter })}
                />
              </ActionPanel>
            }
          />
        ))}
    </Widget.Stats>
  );
}
