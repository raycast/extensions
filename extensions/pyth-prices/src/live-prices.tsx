import type { LaunchProps } from "@raycast/api";
import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { z } from "zod";
import {
  EditApiKey,
  OpenCommand,
  OpenInTerminal,
  UpgradePlan,
} from "./actions";
import { useEntitledFeeds } from "./catalog";
import { chartLabels } from "./chartLabels";
import { livePricePlans, MAX_FEEDS, streamingHint } from "./consts";
import { POLL_MS } from "./latestPrices";
import { upgradeError } from "./openStream";
import { PriceDetail } from "./PriceDetail";
import { searchFeeds } from "./searchFeeds";
import { useLivePrices } from "./useLivePrices";
import { useWatchlists } from "./useWatchlists";

const ContextSchema = z.object({ feedId: z.int().positive() });

export default function LivePrices({
  launchContext,
}: Pick<LaunchProps, "launchContext">) {
  const { lists, error: storageError } = useWatchlists();
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState(() => {
    const context = ContextSchema.safeParse(launchContext);
    return context.success ? String(context.data.feedId) : undefined;
  });
  const [details, setDetails] = useState(Boolean(selection));
  const { data, error, isLoading, revalidate } = useEntitledFeeds(
    Boolean(query),
  );
  const active = lists?.[0];
  const feeds = useMemo(
    () => (query ? searchFeeds(data ?? [], query) : (active?.feeds ?? [])),
    [query, data, active],
  );
  const frame = useLivePrices(feeds, attempt);
  const catalogError = query && !data ? error : undefined;
  const problem =
    catalogError?.message ??
    frame?.error ??
    (!query && storageError ? "Couldn’t read watchlists" : undefined);
  const needsUpgrade = problem === upgradeError;
  const polled = frame?.charts.some(({ channel }) => channel === "polled");
  const loading =
    !problem &&
    (isLoading || (!query && !active) || (feeds.length > 0 && !frame));
  const resultsTitle = details
    ? "Results"
    : `Search results · Up to ${MAX_FEEDS} feeds`;
  const common = (
    <ActionPanel.Section>
      <OpenCommand
        icon={Icon.Pencil}
        name="watchlists"
        title="Manage Watchlists"
      />
      <Action
        icon={Icon.ArrowClockwise}
        onAction={() => {
          if (catalogError) {
            revalidate();
          }
          setAttempt((current) => current + 1);
        }}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        title="Reconnect"
      />
      {polled && <UpgradePlan title="Upgrade for Live Streaming" />}
      <EditApiKey />
    </ActionPanel.Section>
  );
  // Raycast shows the empty view during a search even while the list is loading.
  const empty = loading
    ? { title: "Loading feeds…" }
    : {
        description: problem
          ? "Check your connection and API key."
          : "Try another symbol or clear the search.",
        title: problem ?? "No matching feeds",
        ...(needsUpgrade && { description: livePricePlans }),
      };

  return (
    <List
      actions={
        <ActionPanel>
          {needsUpgrade && <UpgradePlan />}
          {common}
        </ActionPanel>
      }
      filtering={false}
      isLoading={loading}
      isShowingDetail={details && !!frame?.charts.length}
      onSearchTextChange={(text) => setQuery(text.trim())}
      searchBarPlaceholder="Search all accessible Pyth feeds…"
      throttle
      {...(selection ? { selectedItemId: selection } : {})}
      onSelectionChange={(id) => setSelection(id ?? undefined)}
    >
      {problem || feeds.length === 0 ? (
        <List.EmptyView {...empty} />
      ) : (
        <List.Section
          subtitle={
            polled
              ? `1m change  ·  Every ${POLL_MS / 1000}s  ·  ${streamingHint}`
              : "Price  ·  1m change"
          }
          title={query ? resultsTitle : (active?.name ?? "Watchlist")}
        >
          {feeds.map((feed) => {
            const quote = frame?.charts.find(
              (chart) => chart.id === feed.pyth_lazer_id,
            );
            const labels = chartLabels(
              feed.symbol,
              quote ?? { channel: undefined, pending: true },
            );
            return (
              <List.Item
                accessories={labels.accessories}
                actions={
                  <ActionPanel>
                    <Action
                      icon={Icon.LineChart}
                      onAction={() => setDetails((current) => !current)}
                      title={details ? "Hide Details" : "Show Details"}
                    />
                    <OpenInTerminal symbol={feed.symbol} />
                    {common}
                  </ActionPanel>
                }
                detail={
                  quote &&
                  details &&
                  String(feed.pyth_lazer_id) === selection && (
                    <PriceDetail quote={quote} symbol={feed.symbol} />
                  )
                }
                id={String(feed.pyth_lazer_id)}
                key={feed.pyth_lazer_id}
                title={details ? labels.title : feed.symbol}
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
