import {
  useRadar,
  useAccountEmail,
  trackStatus,
  searching,
  tracksChanged,
} from "./radar";
import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useState } from "react";
import { accountErrorMessage, signIn } from "./account";
import { FeedForm, TrackActions } from "./create-feed";
import { FeedList } from "./feeds";
import { channelTile, sourceIcons } from "./icons";
import { Results } from "./results";
import { Channel, channels, Source, sources } from "./stories";

export default function Browse({
  launchContext,
}: LaunchProps<{ launchContext: { story?: string } }>) {
  const [source, setSource] = useState<Source>();
  const [searchText, setSearchText] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const {
    channelPosts: stories,
    pool,
    label,
    loading,
    syncing,
    syncError,
    needsSignIn,
    refresh,
    checks,
    owner,
    canManage,
  } = useRadar();
  const email = useAccountEmail(owner);
  const feeds = source
    ? checks.filter((c) => c.filters.sources.includes(source))
    : checks;
  const tracks = feeds.filter((c) => c.status !== "stopped");
  const stoppedCount = feeds.length - tracks.length;
  const pending = syncing || signingIn;
  const showSignIn = !pending && (needsSignIn || (!owner && !syncError));
  let feedSubtitle = email ?? "Signed in";
  if (pending) feedSubtitle = "Loading feeds…";
  else if (needsSignIn) feedSubtitle = "Session expired";
  else if (syncError) feedSubtitle = "Sync failed";
  else if (!owner) feedSubtitle = "Signed out";
  else if (!checks.length) feedSubtitle += " · No feeds yet";
  else if (!feeds.length) feedSubtitle += " · No feeds for this source";

  async function viewSavedFeeds() {
    if (signingIn) return;
    setSigningIn(true);
    try {
      await signIn(needsSignIn ? "reconnect" : "browse");
      // A search for "login" would hide the feeds after authorization.
      setSearchText("");
      await tracksChanged();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn’t sign in to AgentRouter",
        message: accountErrorMessage(error),
      });
    } finally {
      setSigningIn(false);
    }
  }

  const story = pool.find((s) => s.id === launchContext?.story);
  if (story) return <Results channel={story.channel} selected={story.id} />;
  const visible = (Object.keys(channels) as Channel[]).filter((id) =>
    stories.some(
      (post) => post.channel === id && (!source || post.source === source),
    ),
  );
  const createFeed = (
    <Action.Push
      title="Create Custom Feed"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<FeedForm />}
    />
  );
  return (
    <List
      isLoading={loading || signingIn || tracks.some(searching)}
      searchBarPlaceholder="Search channels and feeds"
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering
      selectedItemId={visible.includes("switching") ? "switching" : visible[0]}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter channels and feeds by source"
          value={source ?? "all"}
          onChange={(v) => setSource(sources.find((s) => s === v))}
        >
          <List.Dropdown.Item title="All sources" value="all" />
          {sources.map((s) => (
            <List.Dropdown.Item
              key={s}
              title={s}
              value={s}
              icon={sourceIcons[s]}
            />
          ))}
        </List.Dropdown>
      }
    >
      <List.Section title="Free channels" subtitle={label}>
        {!loading && !visible.length && (
          <List.Item
            icon={Icon.Compass}
            title={
              label === "Offline"
                ? "Public channels unavailable"
                : "No posts yet"
            }
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
                {createFeed}
              </ActionPanel>
            }
          />
        )}
        {visible.map((id) => {
          const channel = channels[id];
          return (
            <List.Item
              key={id}
              id={id}
              icon={channelTile(id)}
              title={channel.title}
              keywords={[channel.description]}
              accessories={[
                { text: channel.description },
                { icon: "icons/chevron.png" },
              ]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={"Open " + channel.title}
                    target={<Results channel={id} source={source} />}
                  />
                  <Action.Push
                    title="View All Posts"
                    icon={Icon.List}
                    target={<Results source={source} />}
                  />
                  {createFeed}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      <List.Section title="My Feeds" subtitle={feedSubtitle}>
        {showSignIn && (
          <List.Item
            id="sign-in"
            icon={Icon.Person}
            title={needsSignIn ? "Sign In Again" : "Sign In to AgentRouter"}
            keywords={["login", "account", "AgentRouter"]}
            accessories={[
              { text: "View your saved feeds" },
              { icon: "icons/chevron.png" },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={needsSignIn ? "Sign in Again" : "Sign in"}
                  icon={Icon.Person}
                  onAction={viewSavedFeeds}
                />
                {createFeed}
              </ActionPanel>
            }
          />
        )}
        {!pending && syncError && !needsSignIn && (
          <List.Item
            id="feed-sync-error"
            icon={Icon.ArrowClockwise}
            title="Couldn’t load feeds"
            accessories={[{ text: "Retry" }, { icon: "icons/chevron.png" }]}
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
                {createFeed}
              </ActionPanel>
            }
          />
        )}
        {tracks.map((c) => (
          <List.Item
            key={c.id}
            id={c.id}
            title={c.filters.name}
            icon={Icon.Rss}
            accessories={[
              { text: trackStatus(c) },
              { icon: "icons/chevron.png" },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Matches"
                  target={
                    <Results
                      feed={{
                        id: c.id,
                        ...c.filters,
                        cron: c.cron,
                        timezone: c.timezone,
                      }}
                    />
                  }
                />
                {owner && (
                  <TrackActions track={c} owner={owner} canManage={canManage} />
                )}
                {createFeed}
              </ActionPanel>
            }
          />
        ))}
        {stoppedCount > 0 && (
          <List.Item
            id="stopped-feeds"
            title="Stopped Feeds"
            icon={Icon.Pause}
            accessories={[
              { text: String(stoppedCount) },
              { icon: "icons/chevron.png" },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Stopped Feeds"
                  target={<FeedList stoppedSource={source ?? "all"} />}
                />
                {createFeed}
              </ActionPanel>
            }
          />
        )}
        <List.Item
          id="create-feed"
          title="Create Custom Feed"
          icon={Icon.Plus}
          keywords={["new", "add", "track"]}
          accessories={[
            { text: "Describe what you want to find" },
            { icon: "icons/chevron.png" },
          ]}
          actions={<ActionPanel>{createFeed}</ActionPanel>}
        />
      </List.Section>
    </List>
  );
}
