import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { fetchAllProviders } from "../providers";
import type { ExtensionPrefs, ProviderUsage } from "../types";
import {
  formatCountdown,
  formatProviderSummary,
  formatWindowValue,
  getQuotaColor,
  getShortDisplayName,
  getUsageKey,
  getWidgetEmptyState,
} from "../utils/format";

export default function AiLimitsListWidget() {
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

  // Show connected/stale providers first, then errors, then unconfigured
  const sorted = [...providers].sort((a, b) => {
    const rank = (p: ProviderUsage) => {
      if (p.status === "ok" && p.windows.length > 0) return 0;
      if (p.status === "stale") return 1;
      if (p.status === "error") return 2;
      return 3;
    };
    return rank(a) - rank(b);
  });

  const visible = sorted.filter((p) => p.status !== "unconfigured" || sorted.every((x) => x.status === "unconfigured"));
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
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoading} actions={cardActions}>
      {visible.length === 0 && !isLoading ? <Widget.EmptyState {...getWidgetEmptyState(providers, loadError)} /> : null}
      {visible.slice(0, 12).map((provider) => {
        const primary = provider.windows[0];
        const secondary = provider.windows[1];
        const countdown = primary ? formatCountdown(primary.resetsAt) : undefined;

        const accessories: Widget.Accessory[] = [];
        if (primary) {
          const val = formatWindowValue(primary, showRemaining);
          accessories.push({
            text: { value: val, color: getQuotaColor(primary) },
            tooltip: countdown ? `${primary.fullLabel} • resets in ${countdown}` : primary.fullLabel,
          });
          if (secondary) {
            accessories.push({
              text: {
                value: `${secondary.label} ${formatWindowValue(secondary, showRemaining)}`,
                color: Color.SecondaryText,
              },
              tooltip: secondary.fullLabel,
            });
          } else if (countdown) {
            accessories.push({
              text: { value: countdown, color: Color.SecondaryText },
              tooltip: `Resets in ${countdown}`,
            });
          }
        } else if (provider.status === "error") {
          accessories.push({
            text: { value: "Error", color: Color.Red },
            tooltip: provider.message,
          });
        } else {
          accessories.push({
            text: { value: "Setup", color: Color.SecondaryText },
            tooltip: provider.message,
          });
        }

        const iconColor = primary
          ? getQuotaColor(primary)
          : provider.status === "error"
            ? Color.Red
            : Color.SecondaryText;

        const subtitle = primary
          ? primary.unit === "usd"
            ? provider.plan
            : `${primary.label}${provider.isStale ? " • stale" : ""}`
          : provider.status === "error"
            ? "Error"
            : "Not set";

        return (
          <Widget.List.Item
            key={getUsageKey(provider)}
            id={getUsageKey(provider)}
            title={getShortDisplayName(provider)}
            subtitle={subtitle}
            icon={{ source: provider.isStale ? Icon.Clock : Icon.CircleFilled, tintColor: iconColor }}
            accessories={accessories}
            actions={
              <ActionPanel>
                <Action
                  title="Open AI Limits Dashboard"
                  icon={Icon.Gauge}
                  onAction={() => launchCommand({ name: "dashboard", type: LaunchType.UserInitiated })}
                />
                <Action.OpenInBrowser
                  title={`Open ${getShortDisplayName(provider)} Usage Page`}
                  url={provider.usageUrl}
                />
                <Action.CopyToClipboard
                  title={`Copy ${getShortDisplayName(provider)} Summary`}
                  content={formatProviderSummary(provider, showRemaining)}
                />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
