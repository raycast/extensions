import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useWidgetStatus } from "../hooks/useWidgetStatus";
import { openCommand } from "../lib/errors";
import { getDevices, isMullvad, sortDevices } from "../lib/tailscale";
import type { StatusResponse } from "../lib/types";

// the other devices, online first, as plain values so unchanged polls compare equal
function select(status: StatusResponse) {
  const devices = getDevices(status).filter((d) => !d.self && !isMullvad(d));
  sortDevices(devices);
  return devices.map((d) => ({
    key: d.key,
    name: d.name,
    dns: d.magicDNS,
    ip: d.ipv4,
    os: d.os,
    online: d.online,
    lastSeen: d.lastseen?.toLocaleString(),
  }));
}

export default function TailnetDevices() {
  const { state, refresh } = useWidgetStatus(select);

  const openDevices = (
    <Action
      title="Open All Devices"
      icon={Icon.List}
      onAction={() => openCommand("devices", "Couldn’t open All Devices")}
    />
  );

  return (
    <Widget.List
      isLoading={!state}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {openDevices}
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={state?.error ? (state.offline ? "Tailscale Disconnected" : "Tailscale Unavailable") : "No other devices"}
        subtitle={
          state?.error
            ? state.offline
              ? "Connect to see your devices"
              : state.error.title
            : "Add a device to your tailnet"
        }
      />
      {state?.data?.map((device) => (
        <Widget.List.Item
          key={device.key}
          id={device.key}
          title={device.name}
          icon={{
            value: { source: Icon.CircleFilled, tintColor: device.online ? Color.Green : Color.SecondaryText },
            tooltip: device.online
              ? `Online · ${device.os}`
              : device.lastSeen
                ? `Offline · last seen ${device.lastSeen}`
                : "Offline · never seen",
          }}
          accessories={device.ip ? [{ text: device.ip }] : []}
          actions={
            <ActionPanel>
              {device.ip && <Action.CopyToClipboard title="Copy IP Address" content={device.ip} />}
              <Action.CopyToClipboard title="Copy MagicDNS Name" content={device.dns} />
              {openDevices}
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
