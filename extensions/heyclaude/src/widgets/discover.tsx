import { previewTitle } from "../preview";
import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  categoryLabel,
  newestMcp,
  mcpWidgetDate,
  entryKey,
  parseTrendingFeed,
  parseRecentUpdatesFeed,
  trendingFeedUrl,
  recentUpdatesFeedUrl,
  resolveConfiguredFeedUrl,
} from "../feed";
import { categoryIcon } from "../raycast-ui";

async function discover(url: string, source: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Could not load discovery");
  if (source === "mcp") {
    const latest = newestMcp(await response.text());
    if (latest.length) return latest;
    // A long run of non-MCP additions can fill the entire recent page.
    const all = await fetch(new URL("/data/registry-changelog.json", url), {
      signal: AbortSignal.timeout(8000),
    });
    if (!all.ok) throw new Error("Could not load MCP listings");
    return newestMcp(await all.text());
  }
  const parse =
    source === "recent" ? parseRecentUpdatesFeed : parseTrendingFeed;
  return parse(await response.text())
    .entries.filter((e) => e.title && e.updateKind !== "removed")
    .slice(0, 9);
}

export default function Discover() {
  const prefs = getPreferenceValues<Preferences.Widgets.Discover>();
  const source = prefs.source ?? "mcp";
  const latest = source === "mcp";
  const recent = source === "recent";
  const url = (recent || latest ? recentUpdatesFeedUrl : trendingFeedUrl)(
    resolveConfiguredFeedUrl(prefs),
    latest ? 50 : 9,
  );
  const { data, isLoading, error, revalidate } = useCachedPromise(
    discover,
    [url, source],
    { onError: () => undefined },
  );
  return (
    <Widget.List
      layout={latest ? "tiles" : "rows"}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title={
              latest
                ? "Browse MCP Servers"
                : recent
                  ? "Show Recent Updates"
                  : "Show Trending Resources"
            }
            icon={Icon.List}
            onAction={() =>
              launchCommand({
                name: latest ? "search" : "trending",
                context: latest ? { category: "mcp" } : { source },
                type: LaunchType.UserInitiated,
              })
            }
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    >
      {data?.length ? (
        data.map((entry) => (
          <Widget.List.Item
            id={entry.key}
            key={entry.key}
            title={previewTitle(entry)}
            subtitle={latest ? "New MCP" : categoryLabel(entry.category)}
            accessories={
              latest && entry.dateAdded
                ? [
                    {
                      text: mcpWidgetDate(entry.dateAdded),
                      tooltip: "Listed " + entry.dateAdded,
                    },
                  ]
                : undefined
            }
            icon={categoryIcon(entry.category)}
            actions={
              <ActionPanel>
                <Action
                  title="Show in HeyClaude"
                  icon={Icon.MagnifyingGlass}
                  onAction={() =>
                    launchCommand({
                      name: "search",
                      type: LaunchType.UserInitiated,
                      context: { key: entryKey(entry) },
                    })
                  }
                />
              </ActionPanel>
            }
          />
        ))
      ) : (
        <Widget.EmptyState
          title={error ? "Discovery unavailable" : "No resources yet"}
          subtitle="Open HeyClaude to browse"
        />
      )}
    </Widget.List>
  );
}
