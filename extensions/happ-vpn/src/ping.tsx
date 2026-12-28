import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { isEntryActive } from "./countries";
import {
  CountryServerEntry,
  getCountryFlag,
  getEntryDisplayName,
  loadSubscriptionCatalog,
  recordDiscoveredServer,
  resolveHappMatchNames,
  SubscriptionGroup,
} from "./lib/countries";
import { normalizeServerNameToEnglish } from "./lib/country-names";
import { autoConnectLowestDelayInHapp, getHappStatus, switchHappServerAndConnect } from "./lib/happ";
import { formatPingValue, getPingColor, pingAllServers, runPingSuite } from "./lib/ping";

export default function PingCommand() {
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>("all");
  const [isConnecting, setIsConnecting] = useState(false);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async () => {
      const status = await getHappStatus();
      const catalog = await loadSubscriptionCatalog(status);
      const [suite, allPings] = await Promise.all([runPingSuite(status), pingAllServers(catalog.allServers, status)]);

      return {
        status,
        groups: catalog.groups,
        suite,
        pingById: allPings.byId,
        checkedAt: new Date().toLocaleTimeString(),
      };
    },
    [],
    { keepPreviousData: true },
  );

  const status = data?.status;
  const groups = useMemo(() => data?.groups ?? [], [data?.groups]);
  const pingById = useMemo(() => data?.pingById ?? {}, [data?.pingById]);

  const visibleGroups: SubscriptionGroup[] = useMemo(
    () => (selectedGroupKey === "all" ? groups : groups.filter((g) => g.key === selectedGroupKey)),
    [groups, selectedGroupKey],
  );

  const fastestInView = useMemo(() => {
    let best: { server: CountryServerEntry; group: SubscriptionGroup; latencyMs: number } | null = null;
    for (const group of visibleGroups) {
      for (const srv of group.servers) {
        const res = pingById[srv.id];
        if (res && res.latencyMs !== null) {
          if (!best || res.latencyMs < best.latencyMs) {
            best = { server: srv, group, latencyMs: res.latencyMs };
          }
        }
      }
    }
    return best;
  }, [visibleGroups, pingById]);

  const lockedGroupsInView = useMemo(
    () =>
      visibleGroups.filter(
        (g) => g.isProviderLocked || (g.expectedCount !== null && g.expectedCount > g.servers.length),
      ),
    [visibleGroups],
  );

  async function handleConnectServer(entry: CountryServerEntry, group?: SubscriptionGroup) {
    setIsConnecting(true);
    const displayName = getEntryDisplayName(entry);
    const { primaryName, fallbackName } = resolveHappMatchNames(entry, group);

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Connecting to ${entry.flag} ${displayName}...`,
    });
    try {
      const updated = await switchHappServerAndConnect({
        name: primaryName,
        fallbackName,
        host: entry.host,
        port: entry.port,
        serverId: entry.serverId,
        subscriptionId: entry.subscriptionId,
        guid: entry.guid,
      });
      if (updated.activeServer) {
        await recordDiscoveredServer(updated.activeServer, updated.subscriptions);
      }
      await revalidate();
      const resolvedDisplay = updated.activeServer?.name
        ? normalizeServerNameToEnglish(updated.activeServer.name)
        : displayName;
      if (updated.connected) {
        toast.style = Toast.Style.Success;
        toast.title = `Connected: ${resolvedDisplay}`;
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = `Timed out waiting for ${resolvedDisplay} to connect`;
        toast.message = "Check Happ Desktop for connection status.";
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = `Failed to connect to ${displayName}`;
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleNativeLowestDelay(group?: SubscriptionGroup) {
    setIsConnecting(true);
    const label = group ? group.title : "Happ";
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Auto-pinging all servers in ${label}...`,
    });
    try {
      const updated = await autoConnectLowestDelayInHapp(group?.subscriptionId ?? null);
      if (updated.activeServer) {
        await recordDiscoveredServer(updated.activeServer, updated.subscriptions);
      }
      await revalidate();
      const chosen = updated.activeServer?.name
        ? `${getCountryFlag(updated.activeServer.name)} ${normalizeServerNameToEnglish(updated.activeServer.name)}`
        : "Fastest Server";
      if (updated.connected) {
        toast.style = Toast.Style.Success;
        toast.title = `Connected: ${chosen}`;
        toast.message = updated.activeServer?.host
          ? `${updated.activeServer.host}:${updated.activeServer.port ?? 443}`
          : undefined;
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Timed out waiting for Happ VPN to connect";
        toast.message = "Check Happ Desktop for connection status.";
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Native lowest-ping connect failed";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setIsConnecting(false);
    }
  }

  const refreshAction = (
    <Action
      title="Re-Run Ping Test (All Countries)"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const activeRawName = status?.activeServer?.name;
  const activeDisplayName = activeRawName ? normalizeServerNameToEnglish(activeRawName) : null;
  const activeFlag = activeRawName ? getCountryFlag(activeRawName) : "🌐";

  return (
    <List
      isLoading={isLoading || isConnecting}
      searchBarPlaceholder="Test ping across all countries & connect to lowest ping..."
      searchBarAccessory={
        groups.length > 1 ? (
          <List.Dropdown tooltip="Filter by Subscription" value={selectedGroupKey} onChange={setSelectedGroupKey}>
            <List.Dropdown.Item title={`All Subscriptions (${groups.length})`} value="all" />
            <List.Dropdown.Section title="Subscriptions">
              {groups.map((g) => (
                <List.Dropdown.Item
                  key={g.key}
                  title={g.expectedCount ? `${g.title} (${g.expectedCount})` : g.title}
                  value={g.key}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {error && !data ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Run Ping Test"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {(fastestInView || lockedGroupsInView.length > 0) && (
            <List.Section title="Lowest Ping" subtitle={data?.checkedAt}>
              {fastestInView && (
                <List.Item
                  title={`Fastest: ${fastestInView.server.flag} ${getEntryDisplayName(fastestInView.server)}`}
                  subtitle={fastestInView.group.title}
                  icon={{ source: Icon.Bolt, tintColor: Color.Green }}
                  accessories={[
                    ...(isEntryActive(fastestInView.server, status) && status?.connected
                      ? [{ tag: { value: "Connected", color: Color.Blue } }]
                      : []),
                    {
                      tag: {
                        value: `${fastestInView.latencyMs} ms`,
                        color: Color.Green,
                      },
                    },
                  ]}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Connect to Lowest Ping"
                        icon={Icon.Bolt}
                        onAction={() => handleConnectServer(fastestInView.server, fastestInView.group)}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
              )}

              {lockedGroupsInView.map((lg) => (
                <List.Item
                  key={`native-lowest:${lg.key}`}
                  title={`Auto-Ping Fastest: ${lg.title}`}
                  subtitle={`Via Happ (${lg.expectedCount ?? ""} servers)`}
                  icon={{ source: Icon.Stars, tintColor: Color.Purple }}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Auto-Connect Lowest Ping Via Happ"
                        icon={Icon.Bolt}
                        onAction={() => handleNativeLowestDelay(lg)}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}

          {visibleGroups.map((group) => {
            const sortedServers = [...group.servers].sort((a, b) => {
              const latA = pingById[a.id]?.latencyMs ?? Number.POSITIVE_INFINITY;
              const latB = pingById[b.id]?.latencyMs ?? Number.POSITIVE_INFINITY;
              return latA - latB;
            });

            const countSubtitle =
              group.expectedCount && group.expectedCount > group.servers.length
                ? `${group.servers.length} tested / ${group.expectedCount} in Happ (sorted by ping)`
                : `${group.servers.length} countries (sorted by ping)`;

            return (
              <List.Section key={group.key} title={`Subscription: ${group.title}`} subtitle={countSubtitle}>
                {sortedServers.map((srv, idx) => {
                  const pingRes = pingById[srv.id];
                  const active = isEntryActive(srv, status);
                  const displayName = getEntryDisplayName(srv);
                  const isFastestInSub = idx === 0 && pingRes?.latencyMs !== null && pingRes?.latencyMs !== undefined;

                  const accessories: List.Item.Accessory[] = [];
                  if (active) {
                    accessories.push({
                      tag: {
                        value: status?.connected ? "Connected" : "Selected",
                        color: status?.connected ? Color.Blue : Color.SecondaryText,
                      },
                    });
                  }
                  if (srv.host) {
                    accessories.push({
                      tag: {
                        value: pingRes ? formatPingValue(pingRes.latencyMs) : "...",
                        color: pingRes ? getPingColor(pingRes.latencyMs) : Color.SecondaryText,
                      },
                    });
                  }

                  return (
                    <List.Item
                      key={srv.id}
                      title={`${srv.flag}  ${displayName}`}
                      subtitle={srv.host ? `${srv.host}${srv.port && srv.port !== 443 ? `:${srv.port}` : ""}` : ""}
                      icon={isFastestInSub ? { source: Icon.Bolt, tintColor: Color.Green } : undefined}
                      keywords={[srv.nameEn, srv.nameRu, srv.name, srv.host ?? "", group.title]}
                      accessories={accessories}
                      actions={
                        <ActionPanel>
                          <Action
                            title="Connect to Selected Country"
                            icon={Icon.Wifi}
                            onAction={() => handleConnectServer(srv, group)}
                          />
                          {fastestInView && (
                            <Action
                              title="Connect to Lowest Ping"
                              icon={Icon.Bolt}
                              onAction={() => handleConnectServer(fastestInView.server, fastestInView.group)}
                            />
                          )}
                          {refreshAction}
                        </ActionPanel>
                      }
                    />
                  );
                })}
              </List.Section>
            );
          })}

          <List.Section
            title={
              status?.connected
                ? `1-RTT (${activeFlag} ${activeDisplayName ?? "VPN"})`
                : "Direct Internet 1-RTT (VPN Off)"
            }
          >
            {(data?.suite.endpoints ?? []).map((ep) => (
              <List.Item
                key={ep.label}
                title={ep.label}
                subtitle={
                  ep.error
                    ? `${ep.via} · ${ep.error}`
                    : `${ep.via}${ep.handshakeMs !== null ? ` · Handshake: ${ep.handshakeMs} ms` : ""}`
                }
                icon={{ source: Icon.Gauge, tintColor: getPingColor(ep.rttMs) }}
                accessories={[
                  {
                    tag: {
                      value: formatPingValue(ep.rttMs),
                      color: getPingColor(ep.rttMs),
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    {fastestInView && (
                      <Action
                        title="Connect to Lowest Ping"
                        icon={Icon.Bolt}
                        onAction={() => handleConnectServer(fastestInView.server, fastestInView.group)}
                      />
                    )}
                    {refreshAction}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
