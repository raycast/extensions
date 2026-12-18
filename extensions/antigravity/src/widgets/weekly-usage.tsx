import {
  Action,
  ActionPanel,
  Cache,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchQuotaData, QuotaGroup } from "../lib/quota";
import {
  buildWeeklyUsageSummaries,
  deserializeCachedSnapshot,
  QuotaDisplayMode,
  serializeQuotaGroups,
  UsageSeverity,
} from "../lib/quota-widget";
import { openAntigravityApp } from "../utils";

const cache = new Cache();
const CACHE_KEY = "antigravity-weekly-usage-v1";

function getSeverityColor(severity: UsageSeverity): Color {
  switch (severity) {
    case "critical":
      return Color.Red;
    case "warning":
      return Color.Orange;
    case "normal":
      return Color.Green;
    default:
      return Color.SecondaryText;
  }
}

async function openQuotaDetailsCommand() {
  await launchCommand({ name: "antigravity-quota", type: LaunchType.UserInitiated });
}

export default function WeeklyUsageWidget() {
  const preferences = getPreferenceValues<Preferences.Widgets.WeeklyUsage>();
  const displayMode: QuotaDisplayMode = preferences.displayMode === "remaining" ? "remaining" : "used";

  const [groups, setGroups] = useState<QuotaGroup[]>([]);
  const [fetchedAt, setFetchedAt] = useState<number | undefined>(undefined);
  const [isStale, setIsStale] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchQuotaData();
      const now = Date.now();
      cache.set(CACHE_KEY, serializeQuotaGroups(data, now));
      setGroups(data);
      setFetchedAt(now);
      setIsStale(false);
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cached = deserializeCachedSnapshot(cache.get(CACHE_KEY));
      if (cached) {
        setGroups(cached.groups);
        setFetchedAt(cached.fetchedAt);
        setIsStale(true);
        setError(null);
      } else {
        setGroups([]);
        setFetchedAt(undefined);
        setIsStale(false);
        setError(msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const summaries = useMemo(
    () =>
      buildWeeklyUsageSummaries(groups, {
        displayMode,
        isStale,
        fetchedAt,
      }),
    [groups, displayMode, isStale, fetchedAt],
  );

  const isProcessError = error?.includes("Could not detect any Antigravity processes") ?? false;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      variant={Widget.Gauges.Variant.Ring}
      actions={
        <ActionPanel>
          <Action title="View Quota Details" icon={Icon.BarChart} onAction={openQuotaDetailsCommand} />
          <Action title="Refresh Usage" icon={Icon.ArrowClockwise} onAction={loadData} />
          <Action title="Open Antigravity" icon={Icon.AppWindow} onAction={openAntigravityApp} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState
          title={isProcessError ? "Antigravity Not Running" : "Unable to Load Usage"}
          subtitle={isProcessError ? "Open Antigravity IDE to view weekly usage" : error}
        />
      ) : (
        <Widget.EmptyState title="No Usage Data" subtitle="Open Antigravity IDE to check model quotas" />
      )}

      {summaries.map((summary) => (
        <Widget.Gauges.Item
          key={summary.id}
          id={summary.id}
          title={summary.title}
          subtitle={summary.subtitle}
          value={summary.value}
          fraction={summary.fraction}
          color={getSeverityColor(summary.severity)}
          isStale={isStale}
          tooltip={summary.tooltip}
          actions={
            <ActionPanel>
              <Action title="View Quota Details" icon={Icon.BarChart} onAction={openQuotaDetailsCommand} />
              <Action title="Refresh Usage" icon={Icon.ArrowClockwise} onAction={loadData} />
              <Action title="Open Antigravity" icon={Icon.AppWindow} onAction={openAntigravityApp} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.Gauges>
  );
}
