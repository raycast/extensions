import { Action, ActionPanel, getPreferenceValues, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { useEffect, useState } from "react";
import { FAILURE_TEXT, fetchGasPrices, formatGwei, GAS_TRACKER_URL, GasPriceResult } from "../gas-price";

export default function GasPriceWidget() {
  const { apiKey } = getPreferenceValues<Preferences.Widgets.GasPrice>();
  const [result, setResult] = useState<GasPriceResult>();

  useEffect(() => {
    let active = true;
    fetchGasPrices(apiKey).then((value) => {
      if (active) setResult(value);
    });
    return () => {
      active = false;
    };
  }, [apiKey]);

  const prices = result?.ok ? result.prices : undefined;
  const failure = result && !result.ok ? FAILURE_TEXT[result.reason] : FAILURE_TEXT.unavailable;
  // Average first: quarter-width cards show only the first number.
  const stats = prices
    ? [
        { id: "average", title: "Average", value: prices.average },
        { id: "low", title: "Low", value: prices.low },
        { id: "high", title: "High", value: prices.high },
      ]
    : [];

  return (
    <Widget.Stats
      isLoading={result === undefined}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Etherscan Gas Tracker" url={GAS_TRACKER_URL} />
          {prices && <Action.CopyToClipboard title="Copy Average Gas Price" content={prices.average} />}
          {result?.ok === false && result.reason === "api-key" && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={failure.title} subtitle={failure.subtitle} />
      {stats.map((stat) => (
        <Widget.Stats.Item
          key={stat.id}
          title={stat.title}
          value={`${formatGwei(stat.value)} Gwei`}
          tooltip={`${stat.value} Gwei`}
        />
      ))}
    </Widget.Stats>
  );
}
