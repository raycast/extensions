import { ActionPanel, Action } from "@raycast/api";
import type { Device } from "../lib/types";
import PingAction from "./PingAction";

export default function DeviceActions({ device }: { device: Device }) {
  return (
    <ActionPanel>
      {device.ipv4 && <Action.CopyToClipboard content={device.ipv4} title="Copy IPv4" />}
      {device.magicDNS && <Action.CopyToClipboard content={device.magicDNS} title="Copy MagicDNS" />}
      {device.ipv6 && <Action.CopyToClipboard content={device.ipv6} title="Copy IPv6" />}
      <PingAction device={device} />
    </ActionPanel>
  );
}
