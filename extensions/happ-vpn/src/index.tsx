import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import CountriesCommand from "./countries";
import { getCountryFlag, recordDiscoveredServer } from "./lib/countries";
import { normalizeServerNameToEnglish } from "./lib/country-names";
import {
  getHappStatus,
  HappDeepLinkAction,
  HappStatus,
  triggerHappAction,
  waitForAppClosed,
  waitForConnectionState,
} from "./lib/happ";
import PingCommand from "./ping";

export default function Command() {
  const {
    data: status,
    error,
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
      return { text: "Checking...", color: Color.SecondaryText, icon: Icon.Clock };
    }
    if (!current.installed) {
      return { text: "Not Installed", color: Color.Red, icon: Icon.XMarkCircle };
    }
    if (current.connected) {
      return { text: "Connected", color: Color.Green, icon: Icon.CheckCircle };
    }
    return { text: "Disconnected", color: Color.Orange, icon: Icon.MinusCircle };
  }

  async function handleAction(action: HappDeepLinkAction, label: string, expectedConnected?: boolean): Promise<void> {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `${label}...`,
    });

    try {
      await triggerHappAction(action);
      if (action === "close") {
        const latest = await waitForAppClosed();
        await revalidate();
        if (latest.appRunning || latest.connected) {
          throw new Error("Happ is still running. Close it from the system tray if needed.");
        }
      } else if (typeof expectedConnected === "boolean") {
        const latest = await waitForConnectionState(expectedConnected);
        await revalidate();
        if (latest.connected !== expectedConnected) {
          throw new Error(
            expectedConnected
              ? "Timed out waiting for Happ VPN to connect."
              : "Timed out waiting for Happ VPN to disconnect.",
          );
        }
      } else {
        await revalidate();
      }
      toast.style = Toast.Style.Success;
      toast.title = label;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = label;
      toast.message = err instanceof Error ? err.message : String(err);
    }
  }

  const badge = getStatusBadge(status);
  const activeRawName = status?.activeServer?.name;
  const activeDisplayName = activeRawName ? normalizeServerNameToEnglish(activeRawName) : null;
  const activeFlag = activeRawName ? getCountryFlag(activeRawName) : "🌐";
  const activeSubTitle = status?.subscriptions.find((s) => s.id === status.activeServer?.subscriptionId)?.title;

  const refreshAction = (
    <Action
      title="Refresh Status"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const primaryToggleTitle = status?.connected ? "Disconnect VPN" : "Connect VPN";

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Manage Happ VPN, subscriptions, countries, or ping test...">
      {error && !status ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Check Happ Status"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          <List.Section title="Status & Country">
            <List.Item
              title="VPN Connection"
              subtitle={
                status
                  ? [
                      activeDisplayName ? `${activeFlag} ${activeDisplayName}` : null,
                      activeSubTitle ?? null,
                      status.coreProcesses.length > 0 ? `Core: ${status.coreProcesses.join(", ")}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || (status.appRunning ? "Happ" : "")
                  : "Checking..."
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
                  <Action.Push title="Select Country" icon={Icon.Globe} target={<CountriesCommand />} />
                  <Action.Push title="Test Ping (All Countries)" icon={Icon.Bolt} target={<PingCommand />} />
                  {refreshAction}
                </ActionPanel>
              }
            />

            <List.Item
              title={activeDisplayName ? `Country: ${activeFlag} ${activeDisplayName}` : "Select Country"}
              subtitle={[
                activeSubTitle,
                status?.activeServer?.host ? `${status.activeServer.host}:${status.activeServer.port ?? 443}` : null,
                status && status.subscriptions.length > 1 ? `${status.subscriptions.length} subscriptions` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              icon={{ source: Icon.Globe, tintColor: Color.Blue }}
              actions={
                <ActionPanel>
                  <Action.Push title="Select Country" icon={Icon.Globe} target={<CountriesCommand />} />
                  {refreshAction}
                </ActionPanel>
              }
            />

            <List.Item
              title="Test Ping (All Countries)"
              subtitle="Test ping across all subscriptions & connect to lowest ping"
              icon={{ source: Icon.Bolt, tintColor: Color.Green }}
              actions={
                <ActionPanel>
                  <Action.Push title="Test Ping (All Countries)" icon={Icon.Bolt} target={<PingCommand />} />
                  {refreshAction}
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section title="VPN Controls">
            {status?.connected ? (
              <>
                <List.Item
                  title="Disconnect VPN"
                  subtitle="happ://disconnect"
                  icon={{ source: Icon.Power, tintColor: Color.Red }}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Disconnect VPN"
                        icon={Icon.Power}
                        onAction={() => handleAction("disconnect", "Disconnect VPN", false)}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
                <List.Item
                  title="Connect VPN"
                  subtitle="happ://connect"
                  icon={{ source: Icon.Wifi, tintColor: Color.Green }}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Connect VPN"
                        icon={Icon.Wifi}
                        onAction={() => handleAction("connect", "Connect VPN", true)}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
              </>
            ) : (
              <>
                <List.Item
                  title="Connect VPN"
                  subtitle="happ://connect"
                  icon={{ source: Icon.Wifi, tintColor: Color.Green }}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Connect VPN"
                        icon={Icon.Wifi}
                        onAction={() => handleAction("connect", "Connect VPN", true)}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
                <List.Item
                  title="Disconnect VPN"
                  subtitle="happ://disconnect"
                  icon={{ source: Icon.Power, tintColor: Color.Red }}
                  actions={
                    <ActionPanel>
                      <Action
                        title="Disconnect VPN"
                        icon={Icon.Power}
                        onAction={() => handleAction("disconnect", "Disconnect VPN", false)}
                      />
                      {refreshAction}
                    </ActionPanel>
                  }
                />
              </>
            )}
          </List.Section>

          <List.Section title="Routing & Window">
            <List.Item
              title="Open Happ Window"
              subtitle="happ://open"
              icon={{ source: Icon.Window, tintColor: Color.PrimaryText }}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Happ Window"
                    icon={Icon.Window}
                    onAction={() => handleAction("open", "Open Happ Window")}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
            <List.Item
              title="Enable Routing"
              subtitle="happ://routing"
              icon={{ source: Icon.Globe, tintColor: Color.Green }}
              actions={
                <ActionPanel>
                  <Action
                    title="Enable Routing"
                    icon={Icon.Globe}
                    onAction={() => handleAction("routing", "Enable Routing")}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
            <List.Item
              title="Disable Routing"
              subtitle="happ://routing/off"
              icon={{ source: Icon.Globe, tintColor: Color.Orange }}
              actions={
                <ActionPanel>
                  <Action
                    title="Disable Routing"
                    icon={Icon.Globe}
                    onAction={() => handleAction("routing/off", "Disable Routing")}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
            <List.Item
              title="Close Happ"
              subtitle="happ://close"
              icon={{ source: Icon.XMarkCircle, tintColor: Color.SecondaryText }}
              actions={
                <ActionPanel>
                  <Action
                    title="Close Happ"
                    icon={Icon.XMarkCircle}
                    onAction={() => handleAction("close", "Close Happ")}
                  />
                  {refreshAction}
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      )}
    </List>
  );
}
