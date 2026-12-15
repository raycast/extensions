import { Action, ActionPanel, Clipboard, Icon, LaunchType, Widget, launchCommand, showHUD } from "@raycast/api";
import { tint } from "../lib/look";
import { Network, Status } from "../lib/types";
import { formatRate, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

/** Download and upload now, and this Mac's address on the network, a click from the clipboard. */
export default function NetworkWidget() {
  const speeds = useLive<Status>(["status", "network"], 3_000);
  const address = useLive<Network>(["network"], 60_000);
  const n = speeds.data?.network;
  const empty = !speeds.data ? emptyFor(speeds.error) : undefined;
  const ip = address.data?.ip_address;
  const copy = async () => {
    if (!ip) return;
    await Clipboard.copy(ip);
    await showHUD(`Copied ${ip}`);
  };
  const actions = (
    <ActionPanel>
      {ip && <Action title="Copy IP Address" icon={Icon.Clipboard} onAction={copy} />}
      <Action
        title="Show Network Addresses"
        icon={Icon.Network}
        onAction={() => launchCommand({ name: "network", type: LaunchType.UserInitiated })}
      />
      <Action title="Open Network in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("network")} />
    </ActionPanel>
  );
  return (
    <Widget.Stats isLoading={speeds.isLoading} actions={actions}>
      {empty && <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />}
      {n && (
        <Widget.Stats.Item
          id="down"
          title="Download"
          value={formatRate(n.download_mb_per_s)}
          color={tint("network")}
          actions={actions}
        />
      )}
      {n && (
        <Widget.Stats.Item
          id="up"
          title="Upload"
          value={formatRate(n.upload_mb_per_s)}
          color={tint("network")}
          actions={actions}
        />
      )}
      {ip && (
        <Widget.Stats.Item
          id="ip"
          title={address.data?.connection ?? "IP address"}
          value={ip}
          tooltip={address.data?.router ? `Router ${address.data.router}` : undefined}
          actions={
            <ActionPanel>
              <Action title="Copy IP Address" icon={Icon.Clipboard} onAction={copy} />
            </ActionPanel>
          }
        />
      )}
    </Widget.Stats>
  );
}
