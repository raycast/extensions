import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { ErrorView, rebootRouter, runChange, useSectionOrder } from "./components";
import {
  getVpnClientStatus,
  optional,
  getVpnServerStatus,
  setVpnClient,
  setVpnClientDevice,
  setVpnClientServer,
  setVpnServer,
} from "./lib/api";
import { titleCase } from "./lib/format";
import { displayMac } from "./lib/net";
import { useRouterData, type Page } from "./lib/data";
import { withRouter } from "./lib/session";

async function loadVpn() {
  return withRouter(async (client) => {
    const [server, vpnClient] = await Promise.all([
      optional("vpn_server", () => getVpnServerStatus(client)),
      optional("vpn_client", () => getVpnClientStatus(client)),
    ]);
    return { server, vpnClient };
  });
}

function stateTag(on: boolean) {
  return { tag: { value: on ? "On" : "Off", color: on ? Color.Green : Color.SecondaryText } };
}

const SECTIONS = ["server", "client", "devices"] as const;
type SectionId = (typeof SECTIONS)[number];

export const vpnPage: Page<Awaited<ReturnType<typeof loadVpn>>> = { key: "vpn", load: loadVpn };

export default function Vpn() {
  const { data, isLoading, error, revalidate } = useRouterData(vpnPage);
  const sections = useSectionOrder("vpn", SECTIONS);
  const visible = SECTIONS.filter((id) =>
    id === "server"
      ? Boolean(data?.server)
      : id === "client"
        ? Boolean(data?.vpnClient)
        : Boolean(data?.vpnClient?.devices.length),
  );

  const common = (section?: SectionId) => (
    <>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action
          title="Reboot Router"
          icon={Icon.RotateClockwise}
          style={Action.Style.Destructive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={rebootRouter}
        />
      </ActionPanel.Section>
      {section && sections.actions(section, visible)}
    </>
  );

  const toggle = (title: string, on: boolean, work: Parameters<typeof runChange>[2]) => (
    <Action
      title={on ? `Turn off ${title}` : `Turn on ${title}`}
      icon={Icon.Switch}
      shortcut={{ modifiers: ["cmd"], key: "t" }}
      onAction={async () => {
        const done = await runChange(
          on ? `Turning Off ${title}…` : `Turning On ${title}…`,
          `${title} Turned ${on ? "Off" : "On"}`,
          work,
        );
        if (done) revalidate();
      }}
    />
  );

  if (error && !data) {
    return (
      <List isLoading={isLoading}>
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const server = data?.server;
  const vpnClient = data?.vpnClient;

  return (
    <List isLoading={isLoading || sections.isLoading} searchBarPlaceholder="Filter VPN settings">
      {data && !server && !vpnClient && (
        <List.EmptyView
          icon={Icon.Lock}
          title="No VPN Features"
          description="This router doesn't offer a VPN server or VPN client."
          actions={<ActionPanel>{common()}</ActionPanel>}
        />
      )}
      {sections.render({
        server: server && (
          <List.Section key="server" title="VPN Server" subtitle="Connect to your home network from outside">
            <List.Item
              title="OpenVPN"
              icon={{ source: Icon.Lock, tintColor: server.openVpnEnabled ? Color.Green : Color.SecondaryText }}
              accessories={[
                { text: `${server.openVpnClients} connected`, icon: Icon.Person },
                stateTag(server.openVpnEnabled),
              ]}
              actions={
                <ActionPanel>
                  {toggle("OpenVPN Server", server.openVpnEnabled, (c) =>
                    setVpnServer(c, "openvpn", !server.openVpnEnabled),
                  )}
                  {common("server")}
                </ActionPanel>
              }
            />
            <List.Item
              title="PPTP"
              icon={{ source: Icon.Lock, tintColor: server.pptpEnabled ? Color.Green : Color.SecondaryText }}
              accessories={[
                { text: `${server.pptpClients} connected`, icon: Icon.Person },
                stateTag(server.pptpEnabled),
              ]}
              actions={
                <ActionPanel>
                  {toggle("PPTP Server", server.pptpEnabled, (c) => setVpnServer(c, "pptp", !server.pptpEnabled))}
                  {common("server")}
                </ActionPanel>
              }
            />
          </List.Section>
        ),
        client: vpnClient && (
          <List.Section key="client" title="VPN Client" subtitle="Route chosen devices through an outside VPN">
            <List.Item
              title="VPN Client"
              icon={{ source: Icon.Globe, tintColor: vpnClient.enabled ? Color.Green : Color.SecondaryText }}
              accessories={[stateTag(vpnClient.enabled)]}
              actions={
                <ActionPanel>
                  {toggle("VPN Client", vpnClient.enabled, (c) => setVpnClient(c, !vpnClient.enabled))}
                  {common("client")}
                </ActionPanel>
              }
            />
            {vpnClient.servers.map((item) => (
              <List.Item
                key={item.id}
                title={item.name || item.id}
                subtitle={item.protocol.toUpperCase()}
                icon={{ source: Icon.Network, tintColor: item.active ? Color.Green : Color.SecondaryText }}
                accessories={[{ text: titleCase(item.status) }, stateTag(item.active)]}
                actions={
                  <ActionPanel>
                    {toggle("VPN Server", item.active, (c) => setVpnClientServer(c, item.id, !item.active))}
                    {common("client")}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ),
        devices: vpnClient && vpnClient.devices.length > 0 && (
          <List.Section key="devices" title="Devices Using the VPN">
            {vpnClient.devices.map((device) => (
              <List.Item
                key={device.mac}
                title={device.name || displayMac(device.mac)}
                subtitle={device.name ? displayMac(device.mac) : undefined}
                icon={Icon.Monitor}
                accessories={[stateTag(device.enabled)]}
                actions={
                  <ActionPanel>
                    {toggle("VPN for Device", device.enabled, (c) =>
                      setVpnClientDevice(c, device.mac, !device.enabled),
                    )}
                    <Action.CopyToClipboard
                      title="Copy MAC Address"
                      content={displayMac(device.mac)}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                    />
                    {common("devices")}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ),
      })}
    </List>
  );
}
