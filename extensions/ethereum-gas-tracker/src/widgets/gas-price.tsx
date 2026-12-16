import { Action, ActionPanel, Cache, getPreferenceValues, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  cardFor,
  FAILURE_TEXT,
  fetchGasPrices,
  GAS_TRACKER_URL,
  GasPriceCard,
  GasPriceResult,
  parseCachedPrices,
  statsFor,
} from "../gas-price";

const cache = new Cache();
const CACHE_KEY = "gas-price-widget:last-prices";

function settle(result: GasPriceResult): GasPriceCard {
  const now = Date.now();
  if (result.ok) {
    try {
      cache.set(CACHE_KEY, JSON.stringify({ prices: result.prices, fetchedAt: now }));
    } catch {
      // The fresh card does not need the cache.
    }
    return cardFor(result, undefined);
  }
  return cardFor(result, parseCachedPrices(cache.get(CACHE_KEY), now));
}

export default function GasPriceWidget() {
  const { apiKey } = getPreferenceValues<Preferences.Widgets.GasPrice>();
  const [attempt, setAttempt] = useState(0);
  const [card, setCard] = useState<GasPriceCard>();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetchGasPrices(apiKey)
      .catch((): GasPriceResult => ({ ok: false, reason: "unavailable" }))
      .then((result) => {
        // A replaced request must not write the cache: it may finish after a newer one.
        if (!active) return;
        let next: GasPriceCard;
        try {
          next = settle(result);
        } catch {
          next = { kind: "empty", reason: "unavailable" };
        }
        setCard(next);
        setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiKey, attempt]);

  const keyProblem = card?.kind === "empty" && card.reason === "api-key";
  const failure = card?.kind === "empty" ? FAILURE_TEXT[card.reason] : undefined;
  const freshAverage = card?.kind === "prices" && card.fetchedAt === undefined ? card.prices.average : undefined;
  const openPreferences = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {keyProblem && openPreferences}
          <Action.OpenInBrowser title="Open Etherscan Gas Tracker" url={GAS_TRACKER_URL} />
          {freshAverage && <Action.CopyToClipboard title="Copy Average Gas Price" content={freshAverage} />}
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => setAttempt((n) => n + 1)} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={failure?.title ?? "Loading gas price…"} subtitle={failure?.subtitle} />
      {statsFor(card).map((stat) => (
        <Widget.Stats.Item
          key={stat.id}
          title={stat.title}
          value={stat.value}
          tooltip={stat.tooltip}
          isStale={stat.isStale}
        />
      ))}
    </Widget.Stats>
  );
}
