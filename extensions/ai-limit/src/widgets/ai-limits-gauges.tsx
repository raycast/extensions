import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { fetchAllProviders } from "../providers";
import type { ExtensionPrefs, ProviderUsage, QuotaWindow } from "../types";
import {
  formatCountdown,
  formatProviderSummary,
  formatRelativeAge,
  formatWindowValue,
  getDisplayName,
  getQuotaColor,
  getShortDisplayName,
  getUsageKey,
  getWidgetEmptyState,
  getWindowFraction,
} from "../utils/format";

interface GaugeEntry {
  id: string;
  provider: ProviderUsage;
  window: QuotaWindow;
}

function buildGaugeEntries(providers: ProviderUsage[]): GaugeEntry[] {
  const primaries: GaugeEntry[] = [];
  const secondaries: GaugeEntry[] = [];

  for (const p of providers) {
    if (p.windows.length === 0) continue;
    primaries.push({
      id: `${getUsageKey(p)}-${p.windows[0].id}`,
      provider: p,
      window: p.windows[0],
    });
    if (p.windows[1]) {
      secondaries.push({
        id: `${getUsageKey(p)}-${p.windows[1].id}`,
        provider: p,
        window: p.windows[1],
      });
    }
  }

  // Primary window of every provider first so narrow cards show every subscription
  return [...primaries, ...secondaries].slice(0, 12);
}

export default function AiLimitsGaugesWidget() {
  const prefs = getPreferenceValues<ExtensionPrefs>();
  const showRemaining = prefs.showRemaining !== "used";

  const [providers, setProviders] = useState<ProviderUsage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | undefined>();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchAllProviders(prefs, { forceRefresh: false, forWidget: true });
        if (!cancelled) {
          setProviders(data);
          setLoadError(undefined);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Unexpected error while loading usage.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const entries = buildGaugeEntries(providers);
  const allSummary = providers.map((p) => formatProviderSummary(p, showRemaining)).join("\n");

  const cardActions = (
    <ActionPanel>
      <Action
        title="Open AI Limits Dashboard"
        icon={Icon.Gauge}
        onAction={() => launchCommand({ name: "dashboard", type: LaunchType.UserInitiated })}
      />
      {allSummary ? <Action.CopyToClipboard title="Copy All Summaries" content={allSummary} /> : null}
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );

  return (
    <Widget.Gauges variant={Widget.Gauges.Variant.Ring} isLoading={isLoading} actions={cardActions}>
      {entries.length === 0 && !isLoading ? <Widget.EmptyState {...getWidgetEmptyState(providers, loadError)} /> : null}
      {entries.map(({ id, provider, window }) => {
        const value = formatWindowValue(window, showRemaining);
        const fraction = getWindowFraction(window, showRemaining);
        const countdown = formatCountdown(window.resetsAt);
        const shortName = getShortDisplayName(provider);
        const label = window.unit === "usd" ? shortName : `${shortName} ${window.label}`;
        const tooltipParts = [
          `${getDisplayName(provider)} — ${window.fullLabel}`,
          provider.plan ? `Plan: ${provider.plan}` : undefined,
          countdown ? `Resets in ${countdown}` : undefined,
          provider.isStale ? `Stale (${formatRelativeAge(provider.updatedAt)})` : undefined,
          provider.isStale && provider.message ? provider.message : undefined,
        ].filter(Boolean);

        return (
          <Widget.Gauges.Item
            key={id}
            id={id}
            title={label}
            subtitle={countdown ? `resets ${countdown}` : provider.plan}
            value={value}
            fraction={fraction}
            color={getQuotaColor(window)}
            isStale={provider.isStale}
            tooltip={tooltipParts.join(" • ")}
            actions={
              <ActionPanel>
                <Action
                  title="Open AI Limits Dashboard"
                  icon={Icon.Gauge}
                  onAction={() => launchCommand({ name: "dashboard", type: LaunchType.UserInitiated })}
                />
                <Action.OpenInBrowser title={`Open ${shortName} Usage Page`} url={provider.usageUrl} />
                <Action.CopyToClipboard
                  title={`Copy ${shortName} Summary`}
                  content={formatProviderSummary(provider, showRemaining)}
                />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
