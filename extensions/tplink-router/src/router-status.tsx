import { Action, ActionPanel, Color, Icon, Image, Keyboard, List } from "@raycast/api";
import type { ReactNode } from "react";
import { ErrorView, opensPage, rebootRouter, runChange, useSectionOrder } from "./components";
import ConnectedDevices, { devicesPage } from "./connected-devices";
import DhcpServer, { dhcpPage } from "./dhcp-server";
import { SettingsPage, settingsPageLoader, settingsSpec } from "./settings-page";
import { getIpv4Status, getIpv6Status, getStatus, getWifiNetworks, optional, setWanDhcp, soft } from "./lib/api";
import { formatDuration, isInternetOnline, isMainWifi, onOff, titleCase, wifiLabel } from "./lib/format";
import { displayMac } from "./lib/net";
import { prefetch, useRouterData, type Page } from "./lib/data";
import { routerAddress, withRouter } from "./lib/session";

// In the order of the web interface's Status page: Internet, Wireless, LAN, Guest Network, clients,
// performance. IPv6 rows only appear when IPv6 is on, as in the panel.
const SECTIONS = ["internet", "wifi", "network", "guest", "clients", "performance"] as const;
type SectionId = (typeof SECTIONS)[number];

function percent(value: number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return `${Math.round(value <= 1 ? value * 100 : value)}%`;
}

async function loadOverview() {
  return withRouter(async (client) => {
    // Independent reads go out together instead of one after another.
    const [status, ipv4] = await Promise.all([getStatus(client), soft(getIpv4Status(client))]);
    const [ipv6, wifi] = await Promise.all([
      status.wanIpv6Enabled ? optional("status_ipv6", () => getIpv6Status(client)) : undefined,
      getWifiNetworks(
        client,
        status.wifiForms.map((w) => w.form),
      ),
    ]);
    return { status, ipv4, ipv6, wifi };
  });
}

/** Rows the panel's Status page only shows; ⌘E opens the settings page where they're changed. */
const EDIT_PAGE: Record<string, string> = {
  type: "internet",
  dns1: "internet",
  dns2: "internet",
  mac: "internet",
  "lan-ip": "lan",
  "lan-mask": "lan",
  type6: "ipv6",
};

function chip(value: string, color?: Color): List.Item.Accessory {
  return { tag: color ? { value, color } : value };
}

const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));
const realIp = (value: unknown) => {
  const v = text(value);
  return v && v !== "0.0.0.0" && v !== "::" && v !== "::/0" ? v : undefined;
};

export const statusPage: Page<Awaited<ReturnType<typeof loadOverview>>> = {
  key: "router-status-v3",
  load: loadOverview,
};

/** The Status page; `inline` returns just its sections, for showing it expanded inside the Admin Panel. */
export default function RouterStatus({
  inline,
  launchContext,
}: { inline?: boolean; launchContext?: { page?: string } } = {}) {
  // The widget's Connected Devices row opens that page directly.
  if (launchContext?.page === "devices") return <ConnectedDevices />;
  return <StatusView inline={inline} />;
}

function StatusView({ inline }: { inline?: boolean }) {
  const heading = (title: string) => (inline ? `Status › ${title}` : title);
  const { data, isLoading, error, revalidate } = useRouterData(statusPage, {
    // Warm up the pages this one links to, so they open with data instead of a spinner.
    onData: () =>
      void prefetch(
        [devicesPage, settingsPageLoader("wireless-settings"), settingsPageLoader("guest-network"), dhcpPage].filter(
          Boolean,
        ) as Page<unknown>[],
      ),
  });
  const sections = useSectionOrder("router-status-v2", SECTIONS);
  const wirelessSpec = settingsSpec("wireless-settings");
  const guestSpec = settingsSpec("guest-network");

  if (error && !data) {
    if (inline)
      return (
        <List.Section title="Status">
          <List.Item title={error.message} icon={Icon.Warning} />
        </List.Section>
      );
    return (
      <List isLoading={isLoading}>
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const status = data?.status;
  const raw = status?.raw ?? {};
  const ipv4 = data?.ipv4;
  const online = isInternetOnline(status?.internetStatus);
  const wanType = ipv4?.wanConnectionType ?? status?.wanConnectionType;
  const mainWifi = data?.wifi?.filter((n) => isMainWifi(n.form)) ?? [];
  const guestWifi = data?.wifi?.filter((n) => !isMainWifi(n.form)) ?? [];
  const visible: SectionId[] = SECTIONS.filter((id) =>
    id === "wifi" ? mainWifi.length > 0 : id === "guest" ? guestWifi.length > 0 : true,
  );

  const globalActions = (section: SectionId) => (
    <>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action.OpenInBrowser
          title="Open Web Interface"
          url={routerAddress()}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action
          title="Reboot Router"
          icon={Icon.RotateClockwise}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={rebootRouter}
        />
      </ActionPanel.Section>
      {sections.actions(section, visible)}
    </>
  );

  /** A row whose value sits in a chip on the right; ↩ copies it. */
  const row = (
    section: SectionId,
    key: string,
    title: string,
    value: string | undefined,
    icon: Image.ImageLike,
    options: { color?: Color; extra?: ReactNode; hint?: string; target?: ReactNode } = {},
  ) => {
    const editSpec = EDIT_PAGE[key] ? settingsSpec(EDIT_PAGE[key]) : undefined;
    return value ? (
      <List.Item
        key={key}
        title={title}
        icon={icon}
        keywords={[value]}
        accessories={[
          ...(options.hint ? [{ icon: Icon.Info, tooltip: options.hint }] : []),
          ...(editSpec ? [{ icon: Icon.Pencil, tooltip: `⌘E to edit in ${editSpec.title}` }] : []),
          chip(value, options.color),
          ...(options.target ? [opensPage] : []),
        ]}
        actions={
          <ActionPanel>
            {options.target && (
              <Action.Push title={`Open ${title}`} icon={Icon.ArrowRight} target={options.target} onPop={revalidate} />
            )}
            <Action.CopyToClipboard title={`Copy ${title}`} content={value} shortcut={Keyboard.Shortcut.Common.Copy} />
            {editSpec && (
              <Action.Push
                title={`Edit in ${editSpec.title}`}
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<SettingsPage spec={editSpec} />}
                onPop={revalidate}
              />
            )}
            {options.extra}
            {globalActions(section)}
          </ActionPanel>
        }
      />
    ) : null;
  };

  const wanActions =
    wanType === "dhcp" ? (
      <ActionPanel.Section title="Internet Connection">
        <Action
          title="Renew Internet IP Address"
          icon={Icon.ArrowClockwise}
          onAction={async () => {
            if (await runChange("Renewing Address…", "Address Renewed", (c) => setWanDhcp(c, true))) revalidate();
          }}
        />
        <Action
          title="Release Internet IP Address"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          onAction={async () => {
            const done = await runChange("Releasing Address…", "Address Released", (c) => setWanDhcp(c, false), {
              title: "Release the internet address?",
              message: "The router disconnects from your provider until you renew the address or reboot it.",
              primary: "Release",
            });
            if (done) revalidate();
          }}
        />
      </ActionPanel.Section>
    ) : undefined;

  /** A row that opens its own page, marked with a chevron. */
  const pageRow = (
    section: SectionId,
    key: string,
    title: string,
    icon: Image.ImageLike,
    target: ReactNode,
    accessories: List.Item.Accessory[] = [],
  ) => (
    <List.Item
      key={key}
      title={title}
      icon={icon}
      accessories={[...accessories, opensPage]}
      actions={
        <ActionPanel>
          <Action.Push title={`Open ${title}`} icon={Icon.ArrowRight} target={target} onPop={revalidate} />
          {globalActions(section)}
        </ActionPanel>
      }
    />
  );

  const wirelessPage = wirelessSpec ? <SettingsPage spec={wirelessSpec} /> : null;
  const guestPage = guestSpec ? <SettingsPage spec={guestSpec} /> : null;
  const dhcpOn = ipv4?.lanDhcpEnabled ?? status?.lanDhcpEnabled;
  const activeDevices = status?.devices.filter((d) => d.active).length ?? 0;
  const ipv6On = Boolean(status?.wanIpv6Enabled);

  const content =
    status &&
    data &&
    sections.render({
      internet: (
        <List.Section key="internet" title={heading("Internet")}>
          <List.Item
            title="Internet"
            icon={{
              source: Icon.Globe,
              tintColor: online === false ? Color.Red : online ? Color.Green : Color.SecondaryText,
            }}
            accessories={[
              ...(status.wanUptime ? [{ text: `Up ${formatDuration(status.wanUptime)}`, icon: Icon.Clock }] : []),
              chip(
                titleCase(status.internetStatus) ?? (status.wanIp ? "Has an Address" : "No Address"),
                online === false ? Color.Red : online ? Color.Green : undefined,
              ),
            ]}
            actions={
              <ActionPanel>
                {status.wanIp && (
                  <Action.CopyToClipboard
                    title="Copy Public IP Address"
                    content={status.wanIp}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                )}
                {wanActions}
                {globalActions("internet")}
              </ActionPanel>
            }
          />
          {row(
            "internet",
            "type",
            "Connection Type",
            titleCase(wanType === "dhcp" ? "Dynamic IP" : wanType),
            Icon.Link,
            {
              extra: wanActions,
              hint: "How the router connects to your provider. Dynamic IP gets its address automatically.",
            },
          )}
          {row("internet", "ip", "Public IP Address", ipv4?.wanIp ?? status.wanIp, Icon.Network, {
            extra: wanActions,
            hint: "The address the internet sees. Port forwarding and remote access need a public address from your provider.",
          })}
          {row("internet", "gw", "Gateway", ipv4?.wanGateway ?? status.wanGateway, Icon.ArrowRight, {
            hint: "Your provider's router that all internet traffic goes through.",
          })}
          {row("internet", "mask", "Subnet Mask", ipv4?.wanNetmask ?? realIp(raw.wan_ipv4_netmask), Icon.Hashtag)}
          {row(
            "internet",
            "dns1",
            "Primary DNS",
            ipv4?.wanPrimaryDns ?? realIp(raw.wan_ipv4_pridns),
            Icon.MagnifyingGlass,
            {
              hint: "Turns web addresses into IP addresses.",
            },
          )}
          {row(
            "internet",
            "dns2",
            "Secondary DNS",
            ipv4?.wanSecondaryDns ?? realIp(raw.wan_ipv4_snddns),
            Icon.MagnifyingGlass,
            {
              hint: "Used when the primary DNS server doesn't answer.",
            },
          )}
          {row(
            "internet",
            "mac",
            "Internet MAC Address",
            displayMac(ipv4?.wanMac ?? status.wanMac ?? ""),
            Icon.Fingerprint,
          )}
          {ipv6On &&
            row("internet", "ip6", "IPv6 Address", data.ipv6?.address ?? realIp(raw.wan_ipv6_ip6addr), Icon.Network)}
          {ipv6On && row("internet", "type6", "IPv6 Connection", titleCase(data.ipv6?.connectionType), Icon.Link)}
          {ipv6On && row("internet", "prefix6", "IPv6 Prefix", data.ipv6?.sitePrefix, Icon.Hashtag)}
        </List.Section>
      ),
      wifi: (
        <List.Section key="wifi" title={heading("Wireless")}>
          {mainWifi.map((network) =>
            pageRow(
              "wifi",
              network.form,
              wifiLabel(network.form),
              { source: Icon.Wifi, tintColor: network.enabled ? Color.Green : Color.SecondaryText },
              wirelessPage,
              [
                ...(network.ssid ? [{ text: network.ssid }] : []),
                chip(network.enabled ? "On" : "Off", network.enabled ? Color.Green : undefined),
              ],
            ),
          )}
        </List.Section>
      ),
      network: (
        <List.Section key="network" title={heading("LAN")}>
          {pageRow("network", "dhcp", "DHCP Server", Icon.Tray, <DhcpServer />, [
            chip(onOff(dhcpOn), dhcpOn ? Color.Green : Color.Red),
          ])}
          {row("network", "lan-ip", "Router IP Address", ipv4?.lanIp ?? status.lanIp, Icon.House, {
            hint: "Open this address in a browser to reach the router's web interface.",
          })}
          {row(
            "network",
            "lan-mask",
            "Local Subnet Mask",
            ipv4?.lanNetmask ?? realIp(raw.lan_ipv4_netmask),
            Icon.Hashtag,
          )}
          {row(
            "network",
            "lan-mac",
            "Local MAC Address",
            displayMac(ipv4?.lanMac ?? status.lanMac ?? ""),
            Icon.Fingerprint,
          )}
          {ipv6On && row("network", "lan-ip6", "IPv6 Address", realIp(raw.lan_ipv6_ipaddr), Icon.Network)}
        </List.Section>
      ),
      guest: (
        <List.Section key="guest" title={heading("Guest Network")}>
          {guestWifi.map((network) =>
            pageRow(
              "guest",
              network.form,
              wifiLabel(network.form),
              { source: Icon.TwoPeople, tintColor: network.enabled ? Color.Green : Color.SecondaryText },
              guestPage,
              [
                ...(network.ssid ? [{ text: network.ssid }] : []),
                chip(network.enabled ? "On" : "Off", network.enabled ? Color.Green : undefined),
              ],
            ),
          )}
        </List.Section>
      ),
      clients: (
        <List.Section key="clients" title={heading("Clients")}>
          {pageRow("clients", "devices", "Connected Devices", Icon.Devices, <ConnectedDevices />, [
            chip(`${activeDevices} Online`),
            ...(status.wiredTotal ? [chip(`${status.wiredTotal} Wired`)] : []),
            ...(status.wifiTotal ? [chip(`${status.wifiTotal} Wi-Fi`)] : []),
            ...(status.guestTotal ? [chip(`${status.guestTotal} Guest`)] : []),
            ...(status.iotTotal ? [chip(`${status.iotTotal} IoT`)] : []),
          ])}
        </List.Section>
      ),
      performance: (
        <List.Section key="performance" title={heading("Performance")}>
          {row("performance", "cpu", "CPU Load", percent(status.cpuUsage), Icon.Gauge, {
            hint: "Constantly high load can slow the router down; a reboot often helps.",
          })}
          {row("performance", "mem", "Memory Usage", percent(status.memUsage), Icon.MemoryChip)}
        </List.Section>
      ),
    });
  if (inline)
    return (
      content || (
        <List.Section title="Status">
          <List.Item title="Loading…" icon={Icon.CircleProgress} />
        </List.Section>
      )
    );
  return (
    <List isLoading={isLoading || sections.isLoading} searchBarPlaceholder="Filter router details">
      {content}
    </List>
  );
}
