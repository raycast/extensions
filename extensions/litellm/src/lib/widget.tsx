import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { usageRefreshInterval } from "./cache";
import { startOfMonth, summarizeMonth, toDateString } from "./litellm";
import { DASHBOARD_SHORTCUT } from "./shortcuts";
import { useUsage } from "./use-usage";
import { openDashboard, openPreferences, openUsageCommand } from "./actions";

// Widgets share the menu bar's month-to-date cache entry, so both cards reuse one request.
const WIDGET_MAX_AGE = usageRefreshInterval("5m");

export function useWidgetUsage() {
  const todayStr = toDateString(new Date());
  const usage = useUsage(toDateString(startOfMonth()), todayStr, WIDGET_MAX_AGE);
  const { data, error, fetchedAt } = usage.activity;
  const totals = data ? summarizeMonth(data.results ?? [], todayStr) : undefined;
  // Cached numbers kept after a failed refresh fade out instead of disappearing.
  const isStale = Boolean(error && data);
  const staleTooltip =
    isStale && fetchedAt != null
      ? `Last updated ${new Date(fetchedAt).toLocaleString()}. Refresh failed: ${error?.message}`
      : undefined;
  return { ...usage, totals, isStale, staleTooltip };
}

export function WidgetActions({ onRefresh }: { onRefresh: () => unknown }) {
  return (
    <ActionPanel>
      <Action title="Open Usage" icon={Icon.BarChart} onAction={openUsageCommand} />
      <Action title="Open Dashboard" icon={Icon.Globe} shortcut={DASHBOARD_SHORTCUT} onAction={openDashboard} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
      <Action title="Open Preferences" icon={Icon.Gear} onAction={openPreferences} />
    </ActionPanel>
  );
}
