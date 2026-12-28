import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { memo, ReactNode } from "react";
import { macAddress } from "../lib/address";
import { Device } from "../lib/documents";
import { ago, dateTime } from "../lib/text";
import { mayAnswerSsh, OpenNetfoxAction, RefreshAction, SshActions, WebPageActions } from "./actions";
import { DeviceDetails } from "./device-details";
import { kindOf, levelOf, portsOf, statusOf } from "./look";
import { ValueRow, ValuesRow } from "./metadata";

type Props = {
  device: Device;
  /** What the ages are counted to. */
  now: number;
  /** From an answer Netfox gave before it was closed. */
  isOld: boolean;
  /** What the row says at its end when the side pane is shown. */
  accessory?: "risk" | "joined";
  showsPane: boolean;
  onTogglePane: () => void;
  onRefresh: () => void;
};

/** One device, as a row and its side pane. A `memo`: Raycast draws every row again at each keystroke. */
export const DeviceItem = memo(function DeviceItem(props: Props) {
  const { device, now, isOld, accessory = "risk", showsPane, onTogglePane, onRefresh } = props;
  const kind = kindOf(device.kind);
  const status = statusOf(device.online, isOld);
  const risk = levelOf(device.risk);
  const riskTitle = device.risk ? `${risk.title} risk` : "Ports not scanned: its risk is not known";
  const joined = device.firstSeen === null ? [] : [{ text: ago(device.firstSeen, now), tooltip: "First seen" }];
  const lastSeen =
    device.online || device.lastSeen === null ? [] : [{ text: ago(device.lastSeen, now), tooltip: "Last seen" }];

  return (
    <List.Item
      icon={{
        value: { source: kind.icon, tintColor: status.color },
        tooltip: `${kind.title}, ${status.title.toLowerCase()}`,
      }}
      title={device.name}
      subtitle={showsPane ? undefined : [device.ipv4, device.vendor].filter(Boolean).join("  ·  ")}
      accessories={[
        ...(device.thisMac ? [{ tag: "This Mac" }] : []),
        ...(accessory === "joined" ? joined : showsPane ? [] : lastSeen),
        ...(accessory === "risk" || !showsPane
          ? [showsPane ? { icon: risk.icon, tooltip: riskTitle } : { tag: { value: risk.title, color: risk.color } }]
          : []),
      ]}
      detail={<DevicePane device={device} now={now} isOld={isOld} />}
      actions={
        <DeviceActions device={device} onRefresh={onRefresh}>
          <Action
            title={showsPane ? "Hide Side Pane" : "Show Side Pane"}
            icon={Icon.Sidebar}
            onAction={onTogglePane}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          />
        </DeviceActions>
      }
    />
  );
});

function DevicePane({ device, now, isOld }: Pick<Props, "device" | "now" | "isOld">) {
  const status = statusOf(device.online, isOld);
  const risk = levelOf(device.risk);
  const { Metadata } = List.Item.Detail;
  return (
    <List.Item.Detail
      metadata={
        <Metadata>
          <ValueRow title="Status" value={status.title} color={status.color} />
          <ValueRow title="IP Address" value={device.ipv4} />
          <ValueRow title="IPv6 Address" value={device.ipv6} />
          <ValueRow title="MAC Address" value={device.mac} />
          <Metadata.Separator />
          <ValueRow title="Kind" value={kindOf(device.kind).title} />
          <ValueRow title="Maker" value={device.vendor} />
          <ValueRow title="Model" value={device.model} />
          <ValuesRow title="Services" values={device.services} />
          <Metadata.Separator />
          <ValueRow title="Risk" value={risk.title} color={risk.color} />
          <ValuesRow title="Why" values={device.riskReasons} />
          <ValuesRow title="Open Ports" values={portsOf(device.openPorts)} />
          <ValueRow title="Ports Read" value={device.portsReadAt === null ? null : ago(device.portsReadAt, now)} />
          <Metadata.Separator />
          <ValueRow title="First Seen" value={device.firstSeen === null ? null : dateTime(device.firstSeen)} />
          <ValueRow title="Last Seen" value={device.lastSeen === null ? null : ago(device.lastSeen, now)} />
        </Metadata>
      }
    />
  );
}

/** What can be done about a device, wherever it is listed. */
export function DeviceActions(props: { device: Device; onRefresh: () => void; children?: ReactNode }) {
  const { device, onRefresh, children } = props;
  const mac = macAddress(device.mac);
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Push
          title="Show Details"
          icon={Icon.MagnifyingGlass}
          target={<DeviceDetails who={device} onRefreshList={onRefresh} />}
        />
        <WebPageActions address={device.ipv4} openPorts={device.openPorts} />
        {!device.thisMac && mayAnswerSsh(device.openPorts) && <SshActions address={device.ipv4} />}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {device.ipv4 && (
          <Action.CopyToClipboard
            title="Copy IP Address"
            content={device.ipv4}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        {mac && (
          <Action.CopyToClipboard
            title="Copy MAC Address"
            content={mac}
            shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          />
        )}
        <Action.CopyToClipboard title="Copy Name" content={device.name} shortcut={Keyboard.Shortcut.Common.CopyName} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {children}
        <OpenNetfoxAction />
        <RefreshAction onRefresh={onRefresh} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
