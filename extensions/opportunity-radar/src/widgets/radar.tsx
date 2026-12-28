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
  type Channel,
  openTitle,
  storyBadge,
  storyTooltip,
  trackTitle,
} from "../stories";
import { searching, tracksChanged, useRadar } from "../radar";
import { fixedPages } from "../picks";
import { wallet, reconnect } from "../account";
import { positions, useLibrary } from "../storage";

function launch(
  name: "browse" | "create-feed" | "feeds" | "customize",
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

  const {
    channelPosts: stories,
    checks,
    trackIds,
    label,
    loading,
    syncing,
    forFeed,
    refresh,
    syncError,
    needsSignIn,
  } = useRadar();
  const width = Math.min(library?.width ?? 4, compact ? 3 : 4);
  const slots = positions(library, trackIds)
    .slice(0, width)
    .map((id) => {
      const check = checks.find((c) => c.id === id);
      const publicChannel = Object.hasOwn(channels, id)
        ? (id as Channel)
        : undefined;
      const title = publicChannel
        ? channels[publicChannel].title
        : (check?.filters.name ?? "My Track");
      const rows = publicChannel
        ? stories.filter((s) => s.channel === publicChannel)
        : check
          ? forFeed({ id, ...check.filters })
          : [];
      return { id, check, title, publicChannel, rows };
    });
  const items = fixedPages(
    slots.map((s) => s.rows),
    compact,
  );
  const publicOnly = slots.every((s) => !!s.publicChannel);
  const publicError = label !== "Public" && slots.some((s) => s.publicChannel);
  const unavailable = label === "Offline" && publicError;
  const allUnavailable = slots.every((slot) =>
    slot.publicChannel ? unavailable : syncError,
  );
  const syncTitle = needsSignIn ? "Session expired" : "Feed sync failed";
  const retry = (
    <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />
  );
  const signIn = (
    <Action
      title="Sign in to AgentRouter"
      icon={Icon.Person}
      onAction={async () => {
        try {
          await reconnect();
          await tracksChanged();
        } catch {
          throw new Error("Could not sign in to AgentRouter. Try again.");
        }
      }}
    />
  );
  const empty = error
    ? {
        title: "Cannot load widget settings",
        subtitle: "Reopen Raycast to retry",
      }
    : allUnavailable
      ? {
          title: syncError ? syncTitle : "Public channels unavailable",
          subtitle: needsSignIn
            ? "Sign in to sync your feeds"
            : "Check your connection and retry",
        }
      : { title: "Loading Opportunity Radar" };
  return (
    <Widget.List
      layout={compact ? Widget.List.Layout.Rows : Widget.List.Layout.Tiles}
      isLoading={loading || (!library && !error)}
      actions={
        <ActionPanel>
          <Action
            title="Browse Public Channels"
            icon={Icon.Compass}
            onAction={() => launch("browse")}
          />
          {needsSignIn && signIn}
          {(publicError || (syncError && !needsSignIn)) && retry}
          <Action
            title="Customize Widget"
            icon={Icon.Gear}
            onAction={() => launch("customize")}
          />
          {checks.some((c) => c.warning) && (
            <Action.OpenInBrowser
              title="Add Funds"
              url={wallet}
              icon={Icon.Plus}
            />
          )}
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
      <Widget.EmptyState {...empty} />
      {!error &&
        library &&
        !allUnavailable &&
        !syncing &&
        (!loading || stories.length > 0 || checks.length > 0) &&
        items.map(({ column, page, row, story: s }) => {
          const { id, check, title, publicChannel, rows } = slots[column];
          const syncWarning =
            syncError &&
            (!publicChannel ||
              (publicOnly && page === 0 && column === 0 && row === 0));
          const problem = syncWarning
            ? syncTitle
            : publicChannel && unavailable
              ? "Offline"
              : !publicChannel && !check
                ? "Track unavailable"
                : check?.limitReached
                  ? "At limit"
                  : check?.status === "error"
                    ? "Update failed"
                    : check?.status === "stopped"
                      ? "Stopped"
                      : check?.warning === "paused"
                        ? "Paused"
                        : check?.warning === "low"
                          ? "Low balance"
                          : undefined;
          const onFirst = page === 0;
          const note =
            (onFirst &&
              (problem ?? (s && searching(check) ? "Updating…" : undefined))) ||
            (s?.stale || (publicChannel && label === "Cached")
              ? "Cached"
              : undefined);
          const go = () =>
            publicChannel
              ? launch("browse", s ? { story: s.id } : undefined)
              : check
                ? launch("feeds", { feedId: id, story: s?.id })
                : launch("browse");
          const emptyTitle = rows.length
            ? "No more results"
            : searching(check)
              ? "Searching…"
              : "No matches yet";
          const cellId = s ? id + "-" + s.id : `empty:${id}:${page}:${row}`;
          return (
            <Widget.List.Item
              key={cellId}
              id={cellId}
              title={
                s ? (compact ? s.title : s.headline) : (problem ?? emptyTitle)
              }
              subtitle={
                compact
                  ? undefined
                  : {
                      value: title,
                      color: publicChannel ? palette[publicChannel] : undefined,
                    }
              }
              icon={{
                value: publicChannel ? glyph(publicChannel) : Icon.Rss,
                tooltip: title,
              }}
              accessories={
                s
                  ? [{ text: note ?? storyBadge(s), tooltip: storyTooltip(s) }]
                  : compact
                    ? [{ text: title }]
                    : []
              }
              actions={
                <ActionPanel>
                  {syncWarning ? (
                    needsSignIn ? (
                      signIn
                    ) : (
                      retry
                    )
                  ) : publicChannel && unavailable ? (
                    retry
                  ) : (
                    <Action
                      title={
                        s
                          ? "View Story"
                          : "View " + (check ? "Track" : "Channels")
                      }
                      icon={Icon.Eye}
                      onAction={go}
                    />
                  )}
                  {publicChannel && label === "Cached" && !syncWarning && retry}
                  {s && (
                    <Action.OpenInBrowser title={openTitle(s)} url={s.url} />
                  )}
                  {s && (
                    <Action
                      title={trackTitle(s)}
                      icon={Icon.Pin}
                      onAction={() => launch("create-feed", { story: s.id })}
                    />
                  )}
                  <Action
                    title="Customize Widget"
                    icon={Icon.Gear}
                    onAction={() => launch("customize")}
                  />
                  {check?.warning && (
                    <Action.OpenInBrowser
                      title="Add Funds"
                      url={wallet}
                      icon={Icon.Plus}
                    />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
