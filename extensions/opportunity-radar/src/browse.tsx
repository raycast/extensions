import { useRadar } from "./radar";
import { Action, ActionPanel, Icon, LaunchProps, List } from "@raycast/api";
import { useState } from "react";
import { FeedForm } from "./create-feed";
import { channelTile, sourceIcons } from "./icons";
import { Results } from "./results";
import { Channel, channels, Source, sources } from "./stories";

export default function Browse({
  launchContext,
}: LaunchProps<{ launchContext: { story?: string } }>) {
  const [source, setSource] = useState<Source>();
  const { channelPosts: stories, pool, label, loading, refresh } = useRadar();
  const story = pool.find((s) => s.id === launchContext?.story);
  if (story) return <Results channel={story.channel} selected={story.id} />;
  const visible = (Object.keys(channels) as Channel[]).filter((id) =>
    stories.some(
      (post) => post.channel === id && (!source || post.source === source),
    ),
  );
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Browse public channels"
      selectedItemId={visible.includes("switching") ? "switching" : visible[0]}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter channels by source"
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
      {!loading && !stories.length && (
        <List.EmptyView
          icon={Icon.Compass}
          title={
            label === "Offline" ? "Public channels unavailable" : "No posts yet"
          }
          actions={
            label === "Offline" ? (
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
              </ActionPanel>
            ) : undefined
          }
          description={
            label === "Offline"
              ? "Check your connection and try again."
              : "Check back after the next update."
          }
        />
      )}
      <List.Section
        title="Free channels"
        subtitle={label + " · No sign-in needed"}
      >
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
                  <Action.Push
                    title="Create Custom Feed"
                    icon={Icon.Plus}
                    target={<FeedForm />}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
