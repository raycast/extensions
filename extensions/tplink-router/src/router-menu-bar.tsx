import {
  Clipboard,
  Color,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import {
  getFirmware,
  getIpv4Status,
  getPortStatus,
  getStatus,
  getWifiNetworks,
  optional,
  setWifi,
  soft,
  type ConnectedDevice,
  type NetworkKind,
  type WifiNetwork,
} from "./lib/api";
import { errorMessage, formatBytes, formatDuration, isInternetOnline, titleCase, wifiLabel } from "./lib/format";
import { displayMac } from "./lib/net";
import { useRouterData, type Page } from "./lib/data";
import { withRouter } from "./lib/session";
import { RouterError } from "./lib/client";

async function loadMenu() {
  return withRouter(
    async (client) => {
      const [status, firmware, ports, ipv4] = await Promise.all([
        getStatus(client),
        optional("firmware", () => getFirmware(client)),
        optional("router_ports", () => getPortStatus(client)),
        soft(getIpv4Status(client)),
      ]);
      const wifi = await getWifiNetworks(
        client,
        status.wifiForms.map((w) => w.form),
      );
      return { status, firmware, ports: ports ?? [], ipv4, wifi };
      // The menu bar refreshes on its own, so it never signs you out of the web interface in a browser.
    },
    { takeOver: false },
  );
}

async function copy(label: string, value: string, concealed = false) {
  // Passwords are copied concealed, so they stay out of Clipboard History.
  await Clipboard.copy(value, { concealed });
  await showHUD(`Copied ${label}`);
}

function percent(value: number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return `${Math.round(value <= 1 ? value * 100 : value)}%`;
}

const GROUPS: { kind: NetworkKind; title: string }[] = [
  { kind: "wired", title: "Wired" },
  { kind: "main", title: "Wi-Fi" },
  { kind: "guest", title: "Guest Wi-Fi" },
  { kind: "iot", title: "IoT" },
  { kind: "unknown", title: "Other" },
];

function deviceSubtitle(device: ConnectedDevice): string {
  const parts = [device.ip];
  if (device.downSpeed || device.upSpeed) {
    parts.push(`↓ ${formatBytes(device.downSpeed ?? 0)}/s ↑ ${formatBytes(device.upSpeed ?? 0)}/s`);
  }
  if (device.connection.band) parts.push(device.connection.band);
  return parts.filter(Boolean).join("  ·  ");
}

export const menuBarPage: Page<Awaited<ReturnType<typeof loadMenu>>> = { key: "menu-bar", load: loadMenu };

export default function RouterMenuBar() {
  const { data, isLoading, error, revalidate } = useRouterData(menuBarPage, { silent: true });

  const status = data?.status;
  const online = isInternetOnline(status?.internetStatus) ?? (status ? Boolean(status.wanIp) : undefined);
  // The logo is a template image: tinted with the menu bar's own text color, like native icons.
  const icon = { source: "tp-link-menu-bar.svg", tintColor: Color.PrimaryText };
  const inUse = error instanceof RouterError && error.code === "user conflict";
  const title = error && !status ? (inUse ? "In Use" : "Unreachable") : online === false ? "Offline" : undefined;

  async function toggleWifi(network: WifiNetwork) {
    const label = wifiLabel(network.form);
    try {
      await withRouter((client) => setWifi(client, network.form, { enabled: !network.enabled }));
      await showHUD(`${label} turned ${network.enabled ? "off" : "on"}`);
      revalidate();
    } catch (err) {
      await showHUD(`${label}: ${errorMessage(err)}`);
    }
  }

  const active = (status?.devices ?? []).filter((d) => d.active);
  const lanPorts = data?.ports.filter((p) => p.port > 0) ?? [];
  const wanPort = data?.ports.find((p) => p.port === 0);
  const portSpeed = (speed?: number) => (speed ? (speed >= 1000 ? `${speed / 1000} Gbps` : `${speed} Mbps`) : "");
  const dns = [data?.ipv4?.wanPrimaryDns, data?.ipv4?.wanSecondaryDns].filter(Boolean).join(", ");
  const wanType = data?.ipv4?.wanConnectionType ?? status?.wanConnectionType;

  return (
    <MenuBarExtra icon={icon} title={title} isLoading={isLoading} tooltip="TP-Link Router">
      {error && !status && (
        <MenuBarExtra.Section title="Couldn't Reach the Router">
          <MenuBarExtra.Item
            title={
              inUse ? "Someone is signed in to the web interface; open a router command to take over" : error.message
            }
          />
          <MenuBarExtra.Item title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </MenuBarExtra.Section>
      )}
      {status && (
        <MenuBarExtra.Section title="Internet">
          <MenuBarExtra.Item
            title={online === false ? "Offline" : online ? "Online" : (titleCase(status.internetStatus) ?? "Unknown")}
            subtitle={status.wanUptime ? `up ${formatDuration(status.wanUptime)}` : undefined}
            icon={{
              source: Icon.CircleFilled,
              tintColor: online === false ? Color.Red : online ? Color.Green : Color.SecondaryText,
            }}
          />
          {status.wanIp && (
            <MenuBarExtra.Item
              title="Public IP"
              subtitle={status.wanIp}
              icon={Icon.Globe}
              tooltip="Click to copy"
              onAction={() => copy("public IP", status.wanIp!)}
            />
          )}
          {wanType && <MenuBarExtra.Item title="Connection" subtitle={titleCase(wanType)} icon={Icon.Link} />}
          {status.wanGateway && (
            <MenuBarExtra.Item
              title="Gateway"
              subtitle={status.wanGateway}
              icon={Icon.ArrowRight}
              tooltip="Click to copy"
              onAction={() => copy("gateway", status.wanGateway!)}
            />
          )}
          {dns && (
            <MenuBarExtra.Item
              title="DNS"
              subtitle={dns}
              icon={Icon.Book}
              tooltip="Click to copy"
              onAction={() => copy("DNS", dns)}
            />
          )}
        </MenuBarExtra.Section>
      )}
      {status && (
        <MenuBarExtra.Section title={`Devices · ${active.length} online`}>
          {GROUPS.map(({ kind, title: groupTitle }) => {
            const devices = active
              .filter((d) => d.connection.kind === kind)
              .sort((a, b) => (b.downSpeed ?? 0) - (a.downSpeed ?? 0));
            if (devices.length === 0) return null;
            return (
              <MenuBarExtra.Submenu key={kind} title={`${groupTitle} (${devices.length})`}>
                {devices.map((device) => (
                  <MenuBarExtra.Item
                    key={device.mac}
                    title={device.hostname || displayMac(device.mac)}
                    subtitle={deviceSubtitle(device)}
                    tooltip="Click to copy the IP address"
                    onAction={() => copy("IP address", device.ip ?? displayMac(device.mac))}
                  />
                ))}
              </MenuBarExtra.Submenu>
            );
          })}
        </MenuBarExtra.Section>
      )}
      {data && data.wifi.length > 0 && (
        <MenuBarExtra.Section title="Wi-Fi">
          {data.wifi.map((network) => {
            const main = network.form.startsWith("wireless_");
            const password = network.password;
            return (
              <MenuBarExtra.Item
                key={network.form}
                title={network.ssid || wifiLabel(network.form)}
                subtitle={`${wifiLabel(network.form)} · ${network.enabled ? "On" : "Off"}`}
                icon={{ source: Icon.Wifi, tintColor: network.enabled ? Color.Green : Color.SecondaryText }}
                tooltip={main ? "Click to copy the password" : `Click to turn ${network.enabled ? "off" : "on"}`}
                onAction={
                  main
                    ? password
                      ? () => copy(`${network.ssid} password`, password, true)
                      : undefined
                    : () => toggleWifi(network)
                }
              />
            );
          })}
        </MenuBarExtra.Section>
      )}
      {status && (
        <MenuBarExtra.Section title="Router">
          {data?.firmware?.model && (
            <MenuBarExtra.Item
              title={data.firmware.hardwareVersion || data.firmware.model}
              subtitle={data.firmware.firmwareVersion}
              icon={Icon.Box}
            />
          )}
          {(status.cpuUsage !== undefined || status.memUsage !== undefined) && (
            <MenuBarExtra.Item
              title="Load"
              subtitle={[
                percent(status.cpuUsage) && `CPU ${percent(status.cpuUsage)}`,
                percent(status.memUsage) && `Memory ${percent(status.memUsage)}`,
              ]
                .filter(Boolean)
                .join("  ·  ")}
              icon={Icon.Gauge}
            />
          )}
          {data && data.ports.length > 0 && (
            <MenuBarExtra.Item
              title="Ports"
              subtitle={[
                wanPort && `Internet ${wanPort.linkUp ? portSpeed(wanPort.speed) || "up" : "down"}`,
                lanPorts.length > 0 && `LAN ${lanPorts.filter((p) => p.linkUp).length}/${lanPorts.length} connected`,
              ]
                .filter(Boolean)
                .join("  ·  ")}
              icon={Icon.Plug}
            />
          )}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Reboot Router…"
          icon={Icon.RotateClockwise}
          onAction={() =>
            launchCommand({ name: "reboot-router", type: LaunchType.UserInitiated }).catch((err) =>
              showHUD(`Could not open Reboot Router: ${errorMessage(err)}`),
            )
          }
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
