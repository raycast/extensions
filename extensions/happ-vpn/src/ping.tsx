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
import { autoConnectLowestDelayInHapp, getHappStatus, switchHappServerAndConnect } from "./lib/happ";
import { getUiLanguage, getUiStrings, localizeServerName } from "./lib/i18n";
import { formatPingValue, getPingColor, pingAllServers, runPingSuite } from "./lib/ping";

export default function PingCommand() {
  const lang = getUiLanguage();
  const ui = getUiStrings(lang);

  const [selectedGroupKey, setSelectedGroupKey] = useState<string>("all");
  const [isConnecting, setIsConnecting] = useState(false);

  const { data, isLoading, revalidate } = useCachedPromise(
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
    const displayName = getEntryDisplayName(entry, lang);
    const { primaryName, fallbackName } = resolveHappMatchNames(entry, group);

    const toast = await showToast({
      style: Toast.Style.Animated,
      title:
        lang === "ru"
          ? `Подключение к ${entry.flag} ${displayName}...`
          : `Connecting to ${entry.flag} ${displayName}...`,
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
        ? localizeServerName(updated.activeServer.name, lang)
        : displayName;
      toast.style = updated.connected ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = updated.connected ? `${ui.connected}: ${resolvedDisplay}` : resolvedDisplay;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = lang === "ru" ? `Ошибка подключения к ${displayName}` : `Failed to connect to ${displayName}`;
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setIsConnecting(false);
    }
  }

  async function handleNativeLowestDelay(group?: SubscriptionGroup) {
    setIsConnecting(true);
    const label = group ? group.title : "Happ";
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: lang === "ru" ? `Автопинг всех серверов в ${label}...` : `Auto-pinging all servers in ${label}...`,
    });
    try {
      const updated = await autoConnectLowestDelayInHapp(group?.subscriptionId ?? null);
      if (updated.activeServer) {
        await recordDiscoveredServer(updated.activeServer, updated.subscriptions);
      }
      await revalidate();
      const chosen = updated.activeServer?.name
        ? `${getCountryFlag(updated.activeServer.name)} ${localizeServerName(updated.activeServer.name, lang)}`
        : lang === "ru"
          ? "Быстрейший сервер"
          : "Fastest Server";
      toast.style = updated.connected ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = updated.connected ? `${ui.connected}: ${chosen}` : chosen;
      toast.message = updated.activeServer?.host
        ? `${updated.activeServer.host}:${updated.activeServer.port ?? 443}`
        : undefined;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = lang === "ru" ? "Ошибка автоподключения" : "Native lowest-ping connect failed";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setIsConnecting(false);
    }
  }

  const rerunTitle = lang === "ru" ? "Повторить тест пинга (все страны)" : "Re-Run Ping Test (All Countries)";
  const connectLowestTitle = ui.connectToLowestPing;

  const refreshAction = (
    <Action
      title={rerunTitle}
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const activeRawName = status?.activeServer?.name;
  const activeDisplayName = activeRawName ? localizeServerName(activeRawName, lang) : null;
  const activeFlag = activeRawName ? getCountryFlag(activeRawName) : "🌐";

  return (
    <List
      isLoading={isLoading || isConnecting}
      searchBarPlaceholder={
        lang === "ru"
          ? "Тест пинга всех стран по подпискам и подключение к минимальному пингу..."
          : "Test ping across all countries & connect to lowest ping..."
      }
      searchBarAccessory={
        groups.length > 1 ? (
          <List.Dropdown
            tooltip={lang === "ru" ? "Фильтр по подписке" : "Filter by Subscription"}
            value={selectedGroupKey}
            onChange={setSelectedGroupKey}
          >
            <List.Dropdown.Item title={`${ui.allSubscriptions} (${groups.length})`} value="all" />
            <List.Dropdown.Section title={ui.subscriptionsSection}>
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
      {(fastestInView || lockedGroupsInView.length > 0) && (
        <List.Section title={lang === "ru" ? "Минимальный пинг" : "Lowest Ping"} subtitle={data?.checkedAt}>
          {fastestInView && (
            <List.Item
              title={`${ui.fastestTag}: ${fastestInView.server.flag} ${getEntryDisplayName(fastestInView.server, lang)}`}
              subtitle={fastestInView.group.title}
              icon={{ source: Icon.Bolt, tintColor: Color.Green }}
              accessories={[
                ...(isEntryActive(fastestInView.server, status) && status?.connected
                  ? [{ tag: { value: ui.connected, color: Color.Blue } }]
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
                    title={connectLowestTitle}
                    icon={Icon.Bolt}
                    onAction={() => handleConnectServer(fastestInView.server, fastestInView.group)}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
          )}

          {lockedGroupsInView.map((lg) => {
            const autoConnectSubTitle =
              lang === "ru" ? "Автовыбор минимального пинга через Happ" : "Auto-Connect Lowest Ping via Happ";
            return (
              <List.Item
                key={`native-lowest:${lg.key}`}
                title={lang === "ru" ? `Автопинг лучшего в "${lg.title}"` : `Auto-Ping Fastest: ${lg.title}`}
                subtitle={
                  lang === "ru"
                    ? `Через Happ (${lg.expectedCount ?? ""} серверов)`
                    : `Via Happ (${lg.expectedCount ?? ""} servers)`
                }
                icon={{ source: Icon.Stars, tintColor: Color.Purple }}
                actions={
                  <ActionPanel>
                    <Action title={autoConnectSubTitle} icon={Icon.Bolt} onAction={() => handleNativeLowestDelay(lg)} />
                    {refreshAction}
                  </ActionPanel>
                }
              />
            );
          })}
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
            ? lang === "ru"
              ? `${group.servers.length} из ${group.expectedCount} в Happ (по пингу)`
              : `${group.servers.length} tested / ${group.expectedCount} in Happ (sorted by ping)`
            : lang === "ru"
              ? `Стран: ${group.servers.length} (по пингу)`
              : `${group.servers.length} countries (sorted by ping)`;

        return (
          <List.Section key={group.key} title={`${ui.subscriptionPrefix}: ${group.title}`} subtitle={countSubtitle}>
            {sortedServers.map((srv, idx) => {
              const pingRes = pingById[srv.id];
              const active = isEntryActive(srv, status);
              const displayName = getEntryDisplayName(srv, lang);
              const isFastestInSub = idx === 0 && pingRes?.latencyMs !== null && pingRes?.latencyMs !== undefined;

              const accessories: List.Item.Accessory[] = [];
              if (active) {
                accessories.push({
                  tag: {
                    value: status?.connected ? ui.connected : ui.selected,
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

              const connectThisTitle = lang === "ru" ? "Подключиться к этой стране" : "Connect to Selected Country";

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
                        title={connectThisTitle}
                        icon={Icon.Wifi}
                        onAction={() => handleConnectServer(srv, group)}
                      />
                      {fastestInView && (
                        <Action
                          title={connectLowestTitle}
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
            : lang === "ru"
              ? "Прямой 1-RTT (VPN выключен)"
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
                    title={connectLowestTitle}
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
    </List>
  );
}
