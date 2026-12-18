import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  Widget,
} from "@raycast/api";
import { glyph, palette } from "../icons";
import {
  channels,
  openTitle,
  storyBadge,
  storyTooltip,
  trackTitle,
} from "../stories";
import { useRadar } from "../radar";
import { publicPicks } from "../picks";
import { wallet, dashboard } from "../account";
import { useLibrary } from "../storage";

function launch(
  name: "browse" | "create-feed" | "feeds",
  context?: { story: string } | { feedId: string; story?: string },
) {
  return launchCommand({
    name,
    type: LaunchType.UserInitiated,
    context,
  });
}

export default function Radar() {
  const { library, error } = useLibrary(true);
  const compact =
    getPreferenceValues<Preferences.Widgets.Radar>().layout === "rows";
  const active = library?.feeds.find((f) => f.id === library.pin);
  const {
    posts: stories,
    checks,
    label,
    loading,
    forFeed,
    refresh,
  } = useRadar();
  const check = checks.find((c) => c.id === active?.id);
  const items = active
    ? forFeed(active)
    : publicPicks(stories, compact ? 3 : 4);
  const unavailable = !check && label === "Offline";
  return (
    <Widget.List
      layout={compact ? Widget.List.Layout.Rows : Widget.List.Layout.Tiles}
      isLoading={loading || (!library && !error)}
      actions={
        <ActionPanel>
          {unavailable && (
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              onAction={refresh}
            />
          )}
          {check?.warning && (
            <Action.OpenInBrowser
              title="Add Funds"
              url={wallet}
              icon={Icon.Plus}
            />
          )}
          {check && (
            <Action.OpenInBrowser
              title="Manage Feeds on the Dashboard"
              url={dashboard}
              icon={Icon.Globe}
            />
          )}
          {active && (
            <Action
              title="View Pinned Feed"
              icon={Icon.Pin}
              onAction={() => launch("feeds", { feedId: active.id })}
            />
          )}
          <Action
            title="Browse Public Channels"
            icon={Icon.Compass}
            onAction={() => launch("browse")}
          />
          <Action
            title="Create Custom Feed"
            icon={Icon.Plus}
            onAction={() => launch("create-feed")}
          />
          <Action
            title="Manage Feeds"
            icon={Icon.Rss}
            onAction={() => launch("feeds")}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          error
            ? "Cannot read feeds"
            : check?.warning === "paused"
              ? "Daily updates paused"
              : unavailable
                ? "Public channels unavailable"
                : "No matches yet"
        }
        subtitle={
          error
            ? "Reopen Raycast to retry"
            : check?.warning === "paused"
              ? "Add funds to resume daily updates"
              : unavailable
                ? "Check your connection and try again"
                : active
                  ? "Edit the pinned feed or browse public channels"
                  : "Check back after the next update"
        }
      />
      {!error &&
        items.slice(0, 12).map((s, index) => (
          <Widget.List.Item
            key={s.id}
            id={s.id}
            title={compact ? s.title : s.headline}
            subtitle={
              compact
                ? undefined
                : {
                    value:
                      check?.warning === "paused" && index === 0
                        ? "Paused · Add funds"
                        : check?.warning === "low" && index === 0
                          ? "Low balance"
                          : (s.channel === "requests"
                              ? "Issues"
                              : channels[s.channel].title) +
                            (s.stale || label === "Cached"
                              ? " · Cached"
                              : s.change && s.change > 0
                                ? " · ↑ " + s.change
                                : ""),
                    color: palette[s.channel],
                  }
            }
            accessories={[
              {
                text:
                  compact && index === 0 && check?.warning
                    ? check.warning === "paused"
                      ? "Paused"
                      : "Low"
                    : compact && (s.stale || label === "Cached")
                      ? "Cached · " + storyBadge(s)
                      : storyBadge(s),
                tooltip: storyTooltip(s),
              },
            ]}
            icon={{
              value: glyph(s.channel),
              tooltip:
                (active?.name ?? "Opportunity Radar") +
                " · " +
                (check?.status ?? label),
            }}
            actions={
              <ActionPanel>
                <Action
                  title="View Story"
                  icon={Icon.Eye}
                  onAction={() =>
                    active
                      ? launch("feeds", { feedId: active.id, story: s.id })
                      : launch("browse", { story: s.id })
                  }
                />
                <Action.OpenInBrowser title={openTitle(s)} url={s.url} />
                <Action
                  title={trackTitle(s)}
                  icon={Icon.Pin}
                  onAction={() => launch("create-feed", { story: s.id })}
                />
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
