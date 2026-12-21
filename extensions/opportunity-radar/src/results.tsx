import { useRadar, searching, trackStatus } from "./radar";
import { wallet } from "./account";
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
import { FeedForm, TrackActions, ConnectAction } from "./create-feed";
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
  management,
}: {
  story: Story;
  relatedPosts: RelatedPost[];
  compareOnly?: boolean;
  management?: React.ReactNode;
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
        {management}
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
  root,
  channel,
  comparison,
  compareOnly,
  feed: original,
  selected,
  source,
}: {
  root?: boolean;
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
    owner,
    canManage,
    syncing,
    refreshingTracks,
    needsSignIn,
  } = useRadar();
  const scheduled = checks.find((c) => c.id === original?.id);
  const feed = scheduled
    ? { id: scheduled.id, ...scheduled.filters }
    : original;
  const management =
    scheduled && owner ? (
      <TrackActions track={scheduled} owner={owner} canManage={canManage} />
    ) : undefined;
  const running = searching(scheduled);
  const reviewed = scheduled?.summary;
  const counts =
    reviewed &&
    Object.entries(reviewed)
      .map(([source, n]) => source + " " + n)
      .join(" · ");
  const remaining = scheduled?.filters.sources.filter(
    (source) => reviewed?.[source] === undefined,
  );
  const progress = remaining?.length
    ? "Searching " + remaining.join(", ") + "…"
    : "Updating…";
  const unavailable = !comparison && (feed ? syncError : label === "Offline");

  const paused = scheduled?.status === "paused";
  const failed =
    scheduled?.status === "error" || paused || scheduled?.limitReached;
  const trackState =
    scheduled &&
    (failed
      ? {
          title: trackStatus(scheduled),
          description: paused
            ? "Add funds to resume your searches."
            : "Check your description and spending limits.",
        }
      : scheduled.status === "stopped"
        ? {
            title: "Tracking stopped",
            description: "Choose Resume Updates to search again.",
          }
        : !scheduled.checked && scheduled.next
          ? {
              title: "First search scheduled",
              description: new Date(scheduled.next).toLocaleString(),
            }
          : {
              title:
                reviewed && !Object.values(reviewed).some(Boolean)
                  ? "No posts found"
                  : "No matches this time",
              description: scheduled.next
                ? "Next search " + new Date(scheduled.next).toLocaleString()
                : "Try changing your description or sources.",
            });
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
      navigationTitle={root ? undefined : feed?.name}
      isLoading={feed ? refreshingTracks || !!running : loading}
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
      {feed && !syncing && !scheduled && !syncError ? (
        <List.EmptyView
          icon={Icon.Rss}
          title={owner ? "Track no longer available" : "Connect AgentRouter"}
          actions={
            <ActionPanel>
              {!owner && <ConnectAction />}
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ) : running && scheduled && !results.length ? (
        <List.Item
          icon={Icon.MagnifyingGlass}
          title={progress}
          subtitle={
            counts
              ? "Checked · " + counts
              : "Matches will appear here automatically."
          }
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
              {management}
            </ActionPanel>
          }
        />
      ) : scheduled &&
        owner &&
        canManage &&
        !results.length &&
        !paused &&
        scheduled.status !== "stopped" &&
        !scheduled.limitReached ? (
        <List.Section
          title={trackState?.title}
          subtitle={[
            !failed && counts && "Checked · " + counts,
            trackState?.description,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          <List.Item
            id="run-again"
            icon={Icon.ArrowClockwise}
            title="Run Again"
            accessories={[{ text: "Uses AgentRouter credits" }]}
            actions={
              <ActionPanel>
                <TrackActions
                  track={scheduled}
                  owner={owner}
                  canManage={canManage}
                  runFirst
                />
              </ActionPanel>
            }
          />
          <List.Item
            id="edit-track"
            icon={Icon.Pencil}
            title="Edit Track"
            accessories={[
              {
                text:
                  scheduled.filters.description ??
                  scheduled.suggestedDescription ??
                  scheduled.filters.sources.join(" · "),
              },
              { icon: "icons/chevron.png" },
            ]}
            actions={
              <ActionPanel>
                <TrackActions
                  track={scheduled}
                  owner={owner}
                  canManage={canManage}
                  refresh={refresh}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : unavailable && !results.length ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            feed && syncError
              ? "Cannot sync this feed"
              : "Public channels unavailable"
          }
          description={
            feed && needsSignIn
              ? "Sign in again to load your matches."
              : "Check your connection and try again."
          }
          actions={
            <ActionPanel>
              {feed && needsSignIn && <ConnectAction />}
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        (!loading || scheduled) && (
          <List.EmptyView
            icon={failed ? Icon.ExclamationMark : Icon.MagnifyingGlass}
            title={
              compareOnly
                ? "No related discussions found"
                : !results.length && trackState
                  ? trackState.title
                  : "No matching posts"
            }
            description={
              compareOnly
                ? "Clear the search or browse all posts in this update."
                : !results.length && trackState
                  ? trackState.description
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
                  {paused && (
                    <Action.OpenInBrowser title="Add Funds" url={wallet} />
                  )}
                  {scheduled && owner && (
                    <TrackActions
                      track={scheduled}
                      owner={owner}
                      canManage={canManage}
                      refresh={refresh}
                    />
                  )}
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
              ? running
                ? progress
                : "Tracking · " + scheduled.status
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
                    management={management}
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
