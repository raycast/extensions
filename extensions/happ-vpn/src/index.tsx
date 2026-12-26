import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import CountriesCommand from "./countries";
import { getCountryFlag, recordDiscoveredServer } from "./lib/countries";
import { getHappStatus, HappDeepLinkAction, HappStatus, triggerHappAction, waitForConnectionState } from "./lib/happ";
import { getUiLanguage, getUiStrings, localizeServerName } from "./lib/i18n";
import PingCommand from "./ping";

export default function Command() {
  const lang = getUiLanguage();
  const ui = getUiStrings(lang);

  const {
    data: status,
    isLoading,
    revalidate,
  } = useCachedPromise(
    async () => {
      const current = await getHappStatus();
      if (current.activeServer) {
        await recordDiscoveredServer(current.activeServer, current.subscriptions);
      }
      return current;
    },
    [],
    { keepPreviousData: true },
  );

  function getStatusBadge(current: HappStatus | undefined): { text: string; color: Color; icon: Icon } {
    if (!current) {
      return { text: ui.checking, color: Color.SecondaryText, icon: Icon.Clock };
    }
    if (!current.installed) {
      return { text: ui.notInstalled, color: Color.Red, icon: Icon.XMarkCircle };
    }
    if (current.connected) {
      return { text: ui.connected, color: Color.Green, icon: Icon.CheckCircle };
    }
    return { text: ui.disconnected, color: Color.Orange, icon: Icon.MinusCircle };
  }

  async function handleAction(action: HappDeepLinkAction, label: string, expectedConnected?: boolean): Promise<void> {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `${label}...`,
    });

    try {
      await triggerHappAction(action);
      if (typeof expectedConnected === "boolean") {
        await waitForConnectionState(expectedConnected);
      }
      await revalidate();
      toast.style = Toast.Style.Success;
      toast.title = label;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = label;
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  const badge = getStatusBadge(status);
  const activeRawName = status?.activeServer?.name;
  const activeDisplayName = activeRawName ? localizeServerName(activeRawName, lang) : null;
  const activeFlag = activeRawName ? getCountryFlag(activeRawName) : "🌐";
  const activeSubTitle = status?.subscriptions.find((s) => s.id === status.activeServer?.subscriptionId)?.title;

  const refreshTitle = lang === "ru" ? "Обновить статус" : "Refresh Status";
  const refreshAction = (
    <Action
      title={refreshTitle}
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const primaryToggleTitle = status?.connected ? ui.disconnectVpn : ui.connectVpn;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={
        lang === "ru"
          ? "Управление Happ VPN, подписки, выбор страны и тест пинга..."
          : "Manage Happ VPN, subscriptions, countries, or ping test..."
      }
    >
      <List.Section title={ui.statusAndCountry}>
        <List.Item
          title={ui.vpnConnection}
          subtitle={
            status
              ? [
                  activeDisplayName ? `${activeFlag} ${activeDisplayName}` : null,
                  activeSubTitle ?? null,
                  status.coreProcesses.length > 0 ? `Core: ${status.coreProcesses.join(", ")}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || (status.appRunning ? "Happ" : "")
              : ui.checking
          }
          icon={{ source: badge.icon, tintColor: badge.color }}
          accessories={[{ tag: { value: badge.text, color: badge.color } }]}
          actions={
            <ActionPanel>
              <Action
                title={primaryToggleTitle}
                icon={status?.connected ? Icon.Power : Icon.Wifi}
                onAction={() =>
                  handleAction(status?.connected ? "disconnect" : "connect", primaryToggleTitle, !status?.connected)
                }
              />
              <Action.Push title={ui.selectCountry} icon={Icon.Globe} target={<CountriesCommand />} />
              <Action.Push title={ui.pingTest} icon={Icon.Bolt} target={<PingCommand />} />
              {refreshAction}
            </ActionPanel>
          }
        />

        <List.Item
          title={
            activeDisplayName
              ? `${lang === "ru" ? "Страна" : "Country"}: ${activeFlag} ${activeDisplayName}`
              : ui.selectCountry
          }
          subtitle={[
            activeSubTitle,
            status?.activeServer?.host ? `${status.activeServer.host}:${status.activeServer.port ?? 443}` : null,
            status && status.subscriptions.length > 1
              ? lang === "ru"
                ? `Подписок: ${status.subscriptions.length}`
                : `${status.subscriptions.length} subscriptions`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
          icon={{ source: Icon.Globe, tintColor: Color.Blue }}
          actions={
            <ActionPanel>
              <Action.Push title={ui.selectCountry} icon={Icon.Globe} target={<CountriesCommand />} />
              {refreshAction}
            </ActionPanel>
          }
        />

        <List.Item
          title={ui.pingTest}
          subtitle={
            lang === "ru"
              ? "Тест пинга всех стран по подпискам и подключение к минимальному пингу"
              : "Test ping across all subscriptions & connect to lowest ping"
          }
          icon={{ source: Icon.Bolt, tintColor: Color.Green }}
          actions={
            <ActionPanel>
              <Action.Push title={ui.pingTest} icon={Icon.Bolt} target={<PingCommand />} />
              {refreshAction}
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title={ui.vpnControls}>
        {status?.connected ? (
          <>
            <List.Item
              title={ui.disconnectVpn}
              subtitle="happ://disconnect"
              icon={{ source: Icon.Power, tintColor: Color.Red }}
              actions={
                <ActionPanel>
                  <Action
                    title={ui.disconnectVpn}
                    icon={Icon.Power}
                    onAction={() => handleAction("disconnect", ui.disconnectVpn, false)}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
            <List.Item
              title={ui.connectVpn}
              subtitle="happ://connect"
              icon={{ source: Icon.Wifi, tintColor: Color.Green }}
              actions={
                <ActionPanel>
                  <Action
                    title={ui.connectVpn}
                    icon={Icon.Wifi}
                    onAction={() => handleAction("connect", ui.connectVpn, true)}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
          </>
        ) : (
          <>
            <List.Item
              title={ui.connectVpn}
              subtitle="happ://connect"
              icon={{ source: Icon.Wifi, tintColor: Color.Green }}
              actions={
                <ActionPanel>
                  <Action
                    title={ui.connectVpn}
                    icon={Icon.Wifi}
                    onAction={() => handleAction("connect", ui.connectVpn, true)}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
            <List.Item
              title={ui.disconnectVpn}
              subtitle="happ://disconnect"
              icon={{ source: Icon.Power, tintColor: Color.Red }}
              actions={
                <ActionPanel>
                  <Action
                    title={ui.disconnectVpn}
                    icon={Icon.Power}
                    onAction={() => handleAction("disconnect", ui.disconnectVpn, false)}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
          </>
        )}
      </List.Section>

      <List.Section title={ui.routingAndWindow}>
        <List.Item
          title={ui.openHappWindow}
          subtitle="happ://open"
          icon={{ source: Icon.Window, tintColor: Color.PrimaryText }}
          actions={
            <ActionPanel>
              <Action
                title={ui.openHappWindow}
                icon={Icon.Window}
                onAction={() => handleAction("open", ui.openHappWindow)}
              />
              {refreshAction}
            </ActionPanel>
          }
        />
        <List.Item
          title={ui.enableRouting}
          subtitle="happ://routing"
          icon={{ source: Icon.Globe, tintColor: Color.Green }}
          actions={
            <ActionPanel>
              <Action
                title={ui.enableRouting}
                icon={Icon.Globe}
                onAction={() => handleAction("routing", ui.enableRouting)}
              />
              {refreshAction}
            </ActionPanel>
          }
        />
        <List.Item
          title={ui.disableRouting}
          subtitle="happ://routing/off"
          icon={{ source: Icon.Globe, tintColor: Color.Orange }}
          actions={
            <ActionPanel>
              <Action
                title={ui.disableRouting}
                icon={Icon.Globe}
                onAction={() => handleAction("routing/off", ui.disableRouting)}
              />
              {refreshAction}
            </ActionPanel>
          }
        />
        <List.Item
          title={ui.closeHapp}
          subtitle="happ://close"
          icon={{ source: Icon.XMarkCircle, tintColor: Color.SecondaryText }}
          actions={
            <ActionPanel>
              <Action
                title={ui.closeHapp}
                icon={Icon.XMarkCircle}
                onAction={() => handleAction("close", ui.closeHapp, false)}
              />
              {refreshAction}
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
