import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise, withCache } from "@raycast/utils";
import { useState } from "react";

import MonitorActions from "./components/monitor-actions";
import {
  accountKey,
  dashboardUrl,
  getClient,
  getPreferences,
  showApiErrorToast,
  statusColor,
  statusIcon,
} from "./lib/raycast";
import {
  buildTargetIndex,
  classifyStatus,
  computeUptimePercent,
  formatUptime,
  isHistoryTruncated,
  targetKey,
  type StatusKind,
} from "./lib/uptime";
import { UptimelyApiError, describeError, mapWithConcurrency, type Monitor } from "./lib/uptimely-client";

type Filter = "all" | StatusKind | "probing-off";

const SECTIONS: { kind: StatusKind; title: string }[] = [
  { kind: "down", title: "Down" },
  { kind: "degraded", title: "Degraded" },
  { kind: "up", title: "Operational" },
  { kind: "unknown", title: "Unknown" },
];

// `account` keys the cached result to the current API key's project.
async function loadMonitors(
  account: string,
): Promise<{ monitors: Monitor[]; targets: Record<string, string>; truncated: boolean }> {
  void account; // only keys the cache
  const client = getClient();
  const [monitors, config] = await Promise.all([
    client.listAllMonitors(),
    // Targets are only exposed by the config export; the list still works without them.
    client.exportMonitorConfig().catch(() => undefined),
  ]);
  return {
    // Spread to a plain array: the cached value is JSON, which would drop the `truncated` flag.
    monitors: [...monitors],
    targets: Object.fromEntries(buildTargetIndex(config?.monitors ?? [])),
    truncated: monitors.truncated,
  };
}

const UPTIME_TTL_MS = 60 * 60 * 1000;

async function fetchUptimes(account: string, monitorIds: string[]): Promise<Record<string, number | null>> {
  void account; // only keys the cache
  const client = getClient();
  const values = await mapWithConcurrency(monitorIds, 4, async (id) => {
    try {
      const history = await client.getStatusHistory(id, { days: 30, limit: 200 });
      // A cut-off history cannot give a 30-day figure; show "No data" rather than a wrong one.
      if (isHistoryTruncated(history.data, 200, history.window_days)) return null;
      return computeUptimePercent(history.data, history.window_days);
    } catch {
      return null;
    }
  });
  return Object.fromEntries(monitorIds.map((id, i) => [id, values[i]]));
}

// A 30-day figure barely moves within an hour: reuse it instead of one request per monitor per open.
const loadUptimes = withCache(fetchUptimes, { maxAge: UPTIME_TTL_MS });

export default function SearchMonitors() {
  const [filter, setFilter] = useState<Filter>("all");
  const [searchText, setSearchText] = useState("");
  const showUptime = getPreferences().showUptimeInList !== false;

  const account = accountKey();
  const { data, isLoading, error, revalidate } = useCachedPromise(loadMonitors, [account], {
    keepPreviousData: true,
    onError: (err) => showApiErrorToast(err, "Could not load monitors"),
  });
  const monitorIds = data?.monitors.map((m) => m.id) ?? [];
  const uptimes = useCachedPromise(loadUptimes, [account, monitorIds], {
    execute: showUptime && monitorIds.length > 0,
    keepPreviousData: true,
  });

  const refresh = () => {
    // An explicit refresh skips the hour-long uptime cache.
    loadUptimes.clearCache();
    revalidate();
    if (showUptime) uptimes.revalidate();
  };

  const monitors = (data?.monitors ?? []).filter((m) => {
    if (filter === "all") return true;
    if (filter === "probing-off") return m.active_monitoring_disabled;
    return classifyStatus(m.status) === filter;
  });

  if (error && !data) {
    const isKey = error instanceof UptimelyApiError && error.isAuthError;
    return (
      <List searchBarPlaceholder="Search monitors by name or target">
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title={
            isKey
              ? "Check your Uptimely API key"
              : error instanceof UptimelyApiError && error.status !== 0
                ? "Could not load monitors"
                : "Could not reach Uptimely"
          }
          description={describeError(error)}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading || (showUptime && uptimes.isLoading)}
      searchBarPlaceholder="Search monitors by name or target"
      filtering
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by status" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All Monitors" value="all" />
          <List.Dropdown.Item title="Down" value="down" icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }} />
          <List.Dropdown.Item
            title="Degraded"
            value="degraded"
            icon={{ source: Icon.Warning, tintColor: Color.Yellow }}
          />
          <List.Dropdown.Item
            title="Operational"
            value="up"
            icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          />
          <List.Dropdown.Item title="Probing Switched Off" value="probing-off" icon={Icon.Pause} />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Heartbeat}
        title={data?.monitors.length === 0 ? "No monitors yet" : "No matching monitors"}
        description={data?.monitors.length === 0 ? "Add one with the Add Monitor command." : undefined}
      />
      {data?.truncated && (
        <List.Section title="Partial List">
          <List.Item
            icon={{ source: Icon.Info, tintColor: Color.Orange }}
            title={`Showing the first ${data.monitors.length} monitors`}
            subtitle="Open Uptimely to see the rest"
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Uptimely" url={dashboardUrl()} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {SECTIONS.map((section) => {
        const items = monitors.filter((m) => classifyStatus(m.status) === section.kind);
        if (items.length === 0) return null;
        return (
          <List.Section
            key={section.kind}
            title={section.title}
            subtitle={searchText ? undefined : String(items.length)}
          >
            {items.map((monitor) => {
              const target = data?.targets[targetKey(monitor.name, monitor.monitor_type)];
              const uptime = uptimes.data?.[monitor.id];
              const accessories: List.Item.Accessory[] = [];
              if (monitor.active_monitoring_disabled) {
                accessories.push({ icon: Icon.Pause, tooltip: "Probing is switched off for this monitor" });
              }
              if (showUptime && uptime !== undefined) {
                accessories.push({ text: formatUptime(uptime), tooltip: "Uptime over the last 30 days" });
              }
              accessories.push({ tag: { value: monitor.status.name, color: statusColor(monitor.status) } });
              return (
                <List.Item
                  key={monitor.id}
                  icon={statusIcon(monitor.status)}
                  title={monitor.name}
                  subtitle={target ?? monitor.monitor_type}
                  keywords={[monitor.monitor_type, ...(target ? [target] : [])]}
                  accessories={accessories}
                  actions={<MonitorActions monitor={monitor} target={target} uptime={uptime} onRefresh={refresh} />}
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
