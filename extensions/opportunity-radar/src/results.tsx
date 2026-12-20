import { useRadar } from "./radar";
import {
  Action,
  ActionPanel,
  Icon,
  List,
  Keyboard,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { markOpened } from "./picks";
import { FeedForm } from "./create-feed";
import { channelTile, sourceIcons } from "./icons";
import { storyDetail } from "./detail";
import { Feed, related, RelatedPost } from "./matching";
import {
  channels,
  Channel,
  Source,
  Story,
  openTitle,
  storyBadge,
  storyTooltip,
  trackTitle,
} from "./stories";

function Actions({
  story,
  relatedPosts,
  compareOnly,
  feed,
}: {
  story: Story;
  relatedPosts: RelatedPost[];
  compareOnly?: boolean;
  feed?: Feed;
}) {
  return (
    <ActionPanel title={story.title}>
      <ActionPanel.Section>
        {!compareOnly && (
          <Action.OpenInBrowser title={openTitle(story)} url={story.url} />
        )}
        {story.channel === "repos" && (
          <Action.OpenInBrowser
            title="Open GitHub Trending"
            url="https://github.com/trending?since=daily"
          />
        )}
        {relatedPosts.length > 0 && (
          <Action.Push
            title={`View ${relatedPosts.length} Related ${relatedPosts.length === 1 ? "Post" : "Posts"}`}
            icon={Icon.MagnifyingGlass}
            target={
              <Results comparison={{ seed: story, matches: relatedPosts }} />
            }
          />
        )}
        {compareOnly && (
          <Action.OpenInBrowser title={openTitle(story)} url={story.url} />
        )}
        {story.channel !== "repos" && story.channel !== "launches" && (
          <Action.Push
            title={trackTitle(story)}
            icon={Icon.Pin}
            target={<FeedForm seed={story} />}
          />
        )}
        {(story.product ||
          story.channel === "repos" ||
          story.channel === "launches") && (
          <Action.Push
            title={
              story.channel === "requests"
                ? "Track Repository"
                : trackTitle(story)
            }
            icon={Icon.Bell}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "t" },
              Windows: { modifiers: ["ctrl", "shift"], key: "t" },
            }}
            target={<FeedForm seed={story} mode="product" />}
          />
        )}
        {story.channel === "launches" && story.product && (
          <Action.Push
            title="Track My Competitors"
            icon={Icon.ArrowLeftRight}
            target={<FeedForm seed={story} mode="competitors" />}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {feed && (
          <Action.Push
            title="Edit Feed"
            icon={Icon.Pencil}
            target={<FeedForm feed={feed} />}
          />
        )}
        <Action.Push
          title="Create Custom Feed"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<FeedForm />}
        />
        <Action.CopyToClipboard
          title="Copy Story"
          content={[
            story.headline,
            story.summary,
            story.url,
            "Opportunity Radar",
          ]
            .filter(Boolean)
            .join("\n")}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export function Results({
  channel,
  comparison,
  compareOnly,
  feed,
  selected,
  source,
}: {
  channel?: Channel;
  comparison?: { seed: Story; matches: RelatedPost[] };
  compareOnly?: boolean;
  feed?: Feed;
  selected?: string;
  source?: Source;
}) {
  const { push } = useNavigation();
  const [filter, setFilter] = useState<string>(channel ?? "all");
  const seed = comparison?.seed;
  const {
    posts: stories,
    channelPosts,
    pool,
    label,
    forFeed,
    refresh,
    syncError,
    checks,
    loading,
  } = useRadar();
  const scheduled = checks.find((c) => c.id === feed?.id);
  const unavailable =
    !comparison && !scheduled && (label === "Offline" || (!!feed && syncError));
  // Use the exact matches counted on the previous screen, even if a refresh runs.
  const results = (
    comparison?.matches ??
    (feed
      ? forFeed(feed)
      : (filter === "all" ? stories : channelPosts).filter(
          (s) =>
            (!source || source === s.source) &&
            (filter === "all" || s.channel === filter),
        )
    ).map((post) => ({ post, overlap: [] as string[] }))
  )
    .map((entry) => ({
      ...entry,
      relatedPosts: comparison
        ? []
        : related(entry.post, feed ? pool : stories),
    }))
    .filter((entry) => !compareOnly || entry.relatedPosts.length > 0);
  const [focused, setFocused] = useState<string | undefined>(selected);
  const visible = results.find(({ post }) => post.id === focused)?.post;
  useEffect(() => {
    if (!visible?.sourceChecked || feed) return;
    const timer = setTimeout(() => markOpened(visible), 900);
    return () => clearTimeout(timer);
  }, [visible?.id, visible?.sourceChecked, feed]);
  const groups = new Map<string, typeof results>();
  for (const entry of results) {
    const group =
      (!seed && !feed && filter !== "all" && entry.post.section) ||
      (seed || feed
        ? results.length + (results.length === 1 ? " match" : " matches")
        : filter === "repos"
          ? "Recent projects"
          : "Recent");
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(entry);
  }
  const title = seed
    ? "Search related posts"
    : compareOnly
      ? "Choose a discussion to compare"
      : (feed?.name ?? "Search posts");
  return (
    <List
      isLoading={loading}
      isShowingDetail={results.length > 0}
      selectedItemId={focused}
      onSelectionChange={(id) => setFocused(id ?? undefined)}
      searchBarPlaceholder={title}
      searchBarAccessory={
        !comparison && !compareOnly && !feed ? (
          <List.Dropdown
            tooltip="Filter by channel"
            value={filter}
            onChange={setFilter}
          >
            <List.Dropdown.Item title="All channels" value="all" />
            {Object.entries(channels)
              .filter(
                ([id]) =>
                  !source ||
                  channelPosts.some(
                    (post) => post.channel === id && post.source === source,
                  ),
              )
              .map(([id, c]) => (
                <List.Dropdown.Item
                  key={id}
                  title={c.title}
                  value={id}
                  icon={channelTile(id as Channel)}
                />
              ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {unavailable && !results.length ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            feed && syncError
              ? "Cannot sync this feed"
              : "Public channels unavailable"
          }
          description="Check your connection and try again."
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        !loading && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={
              compareOnly
                ? "No related discussions found"
                : scheduled
                  ? "No scheduled matches yet"
                  : "No matching posts"
            }
            description={
              compareOnly
                ? "Clear the search or browse all posts in this update."
                : scheduled
                  ? "Manage daily updates on the dashboard."
                  : "Try another topic or adjust the source filters."
            }
            actions={
              compareOnly ? (
                <ActionPanel>
                  <Action.Push title="Browse All Posts" target={<Results />} />
                </ActionPanel>
              ) : seed ? (
                <ActionPanel>
                  <Action.Push
                    title={trackTitle(seed)}
                    target={<FeedForm seed={seed} />}
                  />
                </ActionPanel>
              ) : feed ? (
                <ActionPanel>
                  <Action.Push
                    title="Edit Feed"
                    target={<FeedForm feed={feed} />}
                  />
                </ActionPanel>
              ) : undefined
            }
          />
        )
      )}
      {[...groups].map(([name, entries]) => (
        <List.Section
          key={name}
          title={name}
          subtitle={
            scheduled
              ? "Daily updates · " + scheduled.status
              : seed
                ? seed.byline
                : [source, entries[0]?.post.stale ? "Cached" : label]
                    .filter(Boolean)
                    .join(" · ")
          }
        >
          {entries.map(({ post, overlap, relatedPosts }) => {
            return (
              <List.Item
                key={post.id}
                id={post.id}
                title={post.title}
                icon={{ value: sourceIcons[post.source], tooltip: post.byline }}
                keywords={[
                  post.source,
                  post.headline,
                  post.byline,
                  ...post.topics,
                  post.product ?? "",
                ]}
                accessories={[
                  {
                    text: compareOnly
                      ? relatedPosts.length + " related"
                      : storyBadge(post),
                    tooltip: storyTooltip(post),
                  },
                ]}
                detail={storyDetail(post, overlap, {
                  count: relatedPosts.length,
                  compare: relatedPosts.length
                    ? () =>
                        push(
                          <Results
                            comparison={{ seed: post, matches: relatedPosts }}
                          />,
                        )
                    : undefined,
                  track: feed
                    ? undefined
                    : () => push(<FeedForm seed={post} />),
                })}
                actions={
                  <Actions
                    story={post}
                    relatedPosts={relatedPosts}
                    compareOnly={compareOnly}
                    feed={feed}
                  />
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
