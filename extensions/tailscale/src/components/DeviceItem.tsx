import { List, Icon, Color } from "@raycast/api";
import type { Device } from "../lib/types";
import DeviceActions from "./DeviceActions";
import { getDeviceListIcon } from "./deviceListIcon";

function connectionText(device: Device): string {
  if (device.online) return "Connected";
  return device.lastseen ? `Last seen ${formatDate(device.lastseen)}` : "Never seen";
}

export default function DeviceItem({ device, showLoginName = true }: { device: Device; showLoginName?: boolean }) {
  return (
    <List.Item
      title={device.name}
      subtitle={[device.ipv4, device.os].filter(Boolean).join("   ")}
      icon={getDeviceListIcon(device.online)}
      accessories={[
        ...(device.ssh ? [{ tag: { value: "SSH", color: Color.Green } }] : []),
        ...(device.self ? [{ text: "This device", icon: Icon.Person }] : []),
        ...(showLoginName && device.loginName ? [{ text: device.loginName }] : []),
        { text: connectionText(device) },
      ]}
      actions={<DeviceActions device={device} />}
    />
  );
}

function formatDate(d: Date) {
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "numeric" });
}
