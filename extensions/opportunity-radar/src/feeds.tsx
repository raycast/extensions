import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchProps,
  List,
  Keyboard,
} from "@raycast/api";
import {
  ConnectAction,
  FeedSignIn,
  FeedForm,
  promptFor,
  TrackActions,
} from "./create-feed";
import { useRadar, useAccountEmail, searching, trackStatus } from "./radar";
import { dashboard, wallet } from "./account";
import { Results } from "./results";
import Customize from "./customize";
import { positions, useLibrary } from "./storage";
import type { Source } from "./stories";

type FeedTarget = { feedId?: string; story?: string };

export default function Feeds({
  launchContext,
}: LaunchProps<{ launchContext: FeedTarget }>) {
  return <FeedList target={launchContext} />;
}

export function FeedList({
  target,
  stoppedSource,
}: {
  target?: FeedTarget;
  stoppedSource?: Source | "all";
}) {
  const { library } = useLibrary();
  const {
    checks: feeds,
    trackIds,
    owner,
    loading,
    canManage,
    syncing,
    needsSignIn,
    syncError,
    refresh,
  } = useRadar();
  const email = useAccountEmail(owner);
  if (syncing) return <List isLoading />;
  if (!owner && (!syncError || needsSignIn))
    return <FeedSignIn purpose={needsSignIn ? "reconnect" : "manage"} />;
  const checks = stoppedSource
    ? feeds.filter(
        (c) =>
          c.status === "stopped" &&
          (stoppedSource === "all" ||
            c.filters.sources.includes(stoppedSource)),
      )
    : feeds;
  const pinned = positions(library, trackIds).slice(0, library?.width ?? 4);
  const current = checks.find((c) => c.id === target?.feedId);
  if (current)
    return (
      <Results
        root
        feed={{ id: current.id, ...current.filters }}
        selected={target?.story}
      />
    );
  const actions = (
    <>
      <Action.Push
        title="Create Custom Feed"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<FeedForm />}
      />
      <Action.Push
        title="Customize Widget"
        icon={Icon.Gear}
        target={<Customize />}
      />
      <Action
        title="Refresh Tracks"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
      />
      <Action.OpenInBrowser
        title="Open Dashboard"
        url={dashboard}
        icon={Icon.Globe}
      />
    </>
  );
  return (
    <List
      isLoading={loading || checks.some(searching)}
      searchBarPlaceholder={
        stoppedSource ? "Search stopped feeds…" : "Search feeds…"
      }
    >
      <List.EmptyView
        icon="agentrouter.png"
        title={
          syncError
            ? "Couldn’t sync tracks"
            : stoppedSource
              ? "No stopped feeds"
              : "No feeds yet"
        }
        description={
          syncError
            ? "Check your connection and try again."
            : email
              ? "Signed in as " + email
              : undefined
        }
        actions={
          <ActionPanel>
            {syncError && (
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            )}
            {!canManage && <ConnectAction />}
            {actions}
          </ActionPanel>
        }
      />
      {owner &&
        [false, true].map((stopped) => {
          const items = checks.filter(
            (c) => (c.status === "stopped") === stopped,
          );
          if (!items.length) return null;
          return (
            <List.Section
              key={String(stopped)}
              title={stopped ? "Stopped" : "My Feeds"}
              subtitle={
                !stopped || !checks.some((c) => c.status !== "stopped")
                  ? email
                  : undefined
              }
            >
              {items.map((track) => {
                const feed = { id: track.id, ...track.filters };
                const pin = pinned.includes(track.id);
                return (
                  <List.Item
                    key={track.id}
                    id={track.id}
                    title={feed.name}
                    subtitle={trackStatus(track)}
                    icon={
                      pin
                        ? { source: Icon.Pin, tintColor: Color.Green }
                        : Icon.Rss
                    }
                    accessories={
                      stopped
                        ? []
                        : [
                            {
                              text:
                                track.warning === "low"
                                  ? "Low balance"
                                  : (track.dailyCap ?? track.cap) ===
                                      "unlimited"
                                    ? "No daily limit"
                                    : "Up to $" +
                                      (track.dailyCap ?? track.cap) +
                                      "/day",
                            },
                          ]
                    }
                    actions={
                      <ActionPanel>
                        <Action.Push
                          title="View Matches"
                          icon={Icon.Eye}
                          target={<Results feed={feed} />}
                        />
                        <TrackActions
                          track={track}
                          owner={owner}
                          canManage={canManage}
                        />
                        {track.warning && (
                          <Action.OpenInBrowser
                            title="Add Funds"
                            url={wallet}
                            icon={Icon.Plus}
                          />
                        )}
                        <ActionPanel.Section>
                          {actions}
                          <Action.CopyToClipboard
                            title="Copy AgentRouter Prompt"
                            content={promptFor(feed)}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          );
        })}
    </List>
  );
}
