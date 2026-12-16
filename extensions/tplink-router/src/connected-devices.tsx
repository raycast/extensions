import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { ErrorView, rebootRouter, ReservationForm, runChange } from "./components";
import {
  blockDevice,
  getAccessControl,
  getReservations,
  getStatus,
  setAccessControl,
  soft,
  type ConnectedDevice,
} from "./lib/api";
import { connectionIcon, connectionLabel, formatBytes, formatDuration } from "./lib/format";
import { displayMac, sameMac } from "./lib/net";
import { useRouterData, type Page } from "./lib/data";
import { withRouter } from "./lib/session";

type Filter = "all" | "wired" | "main" | "guest" | "iot";

async function loadDevices() {
  return withRouter(async (client) => {
    const [status, reservations] = await Promise.all([getStatus(client), soft(getReservations(client))]);
    return { devices: status.devices, reservations: reservations?.list ?? [] };
  });
}

function deviceName(device: ConnectedDevice): string {
  return device.hostname || displayMac(device.mac);
}

async function block(device: ConnectedDevice, onDone: () => void) {
  const name = deviceName(device);
  const blocked = await runChange(
    `Blocking ${name}…`,
    `${name} Blocked`,
    (client) => blockDevice(client, device.mac, device.hostname),
    {
      title: `Block ${name}?`,
      message: "It loses network access until you unblock it in Access Control.",
      primary: "Block",
    },
  );
  if (!blocked) return;
  onDone();

  // The blocked list only takes effect while Access Control is on in blacklist mode.
  try {
    const access = await withRouter(getAccessControl);
    if (access.enabled && access.mode === "blacklist") return;
    await showToast({
      style: Toast.Style.Failure,
      title: "Block Not Active Yet",
      message: access.enabled
        ? "Access Control is in Allow List mode, which ignores the blocked list."
        : "Access Control is off, so the blocked list isn't enforced.",
      primaryAction: {
        title: "Turn On Blocking",
        onAction: () =>
          void runChange(
            "Turning On Access Control…",
            "Blocking Is Active",
            (client) => setAccessControl(client, { enabled: true, mode: "blacklist" }),
            access.enabled
              ? {
                  title: "Switch to Block List Mode?",
                  message:
                    "Access Control is in Allow List mode. Switching lets in every device that isn't on the block list, including devices the allow list kept out.",
                  primary: "Switch",
                  destructive: true,
                }
              : {
                  title: "Turn On Access Control?",
                  message: "Devices on the block list lose access. Everything else stays connected.",
                  primary: "Turn On",
                },
          ),
      },
    });
  } catch {
    // The block itself succeeded; the follow-up check is best effort.
  }
}

export const devicesPage: Page<Awaited<ReturnType<typeof loadDevices>>> = {
  key: "connected-devices",
  load: loadDevices,
};

export default function ConnectedDevices() {
  const [filter, setFilter] = useState<Filter>("all");
  const { data, isLoading, error, revalidate } = useRouterData(devicesPage);

  const devices = (data?.devices ?? [])
    .filter((d) => filter === "all" || d.connection.kind === filter)
    .sort((a, b) => Number(b.active) - Number(a.active) || deviceName(a).localeCompare(deviceName(b)));

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search by name, IP or MAC address"
      searchBarAccessory={
        <List.Dropdown tooltip="Connection" value={filter} onChange={(v) => setFilter(v as Filter)}>
          <List.Dropdown.Item title="All Devices" value="all" />
          <List.Dropdown.Item title="Wired" value="wired" />
          <List.Dropdown.Item title="Wi-Fi" value="main" />
          <List.Dropdown.Item title="Guest Wi-Fi" value="guest" />
          <List.Dropdown.Item title="IoT Network" value="iot" />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <ErrorView error={error} onRetry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Devices} title={isLoading ? "Loading Devices…" : "No Devices"} />
      )}
      {devices.map((device) => {
        const reservation = data?.reservations.find((r) => sameMac(r.mac, device.mac));
        const speed =
          device.downSpeed !== undefined || device.upSpeed !== undefined
            ? `↓ ${formatBytes(device.downSpeed ?? 0)}/s  ↑ ${formatBytes(device.upSpeed ?? 0)}/s`
            : undefined;
        return (
          <List.Item
            key={device.mac}
            title={deviceName(device)}
            subtitle={device.ip}
            keywords={[device.ip ?? "", device.mac, displayMac(device.mac)]}
            icon={connectionIcon(device.connection)}
            accessories={[
              ...(reservation ? [{ icon: Icon.Pin, tooltip: `Reserved: ${reservation.ip}` }] : []),
              ...(speed ? [{ text: speed }] : []),
              ...(device.signal !== undefined ? [{ text: `${device.signal} dBm`, tooltip: "Signal" }] : []),
              ...(device.onlineTime ? [{ text: formatDuration(device.onlineTime), tooltip: "Online for" }] : []),
              { tag: device.active ? connectionLabel(device.connection) : "Offline" },
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {device.ip && (
                    <Action.CopyToClipboard
                      title="Copy IP Address"
                      content={device.ip}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy MAC Address"
                    content={displayMac(device.mac)}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
                  />
                  {device.hostname && (
                    <Action.CopyToClipboard
                      title="Copy Name"
                      content={device.hostname}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.Push
                    title={reservation ? "Edit Address Reservation" : "Reserve IP Address"}
                    icon={Icon.Pin}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                    target={
                      <ReservationForm
                        existing={reservation}
                        initial={{ mac: device.mac, ip: device.ip, name: device.hostname }}
                        onSaved={revalidate}
                      />
                    }
                  />
                  <Action
                    title="Block Device"
                    icon={Icon.MinusCircle}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd"], key: "b" }}
                    onAction={() => block(device, revalidate)}
                  />
                </ActionPanel.Section>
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
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
