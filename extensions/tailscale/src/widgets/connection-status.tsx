import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { useWidgetStatus } from "../hooks/useWidgetStatus";
import { type StatusResponse, MULLVAD_DEVICE_TAG, getDevices, sleep, tailscale } from "../shared";

function select(status: StatusResponse) {
  const all = getDevices(status);
  // mullvad exit nodes aren't tailnet devices, so they're left out of the counts but can still be the exit node
  const devices = all.filter((d) => !d.tags?.includes(MULLVAD_DEVICE_TAG));
  return {
    // the tailscale machine name, as in the device lists, not the os computer name
    hostname: devices[0].name,
    ip: status.Self.TailscaleIPs[0],
    exitNode: all.find((d) => d.exitnode)?.name,
    tailnet: status.CurrentTailnet.Name,
    online: devices.filter((d) => d.online).length,
    total: devices.length,
    health: status.Health ?? [],
  };
}

export default function ConnectionStatus() {
  const { state, refresh } = useWidgetStatus(select);

  async function run(command: "up" | "down") {
    try {
      // widget actions are stopped after about 30s, and `up` waits while a login is pending
      tailscale(command, 20_000);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ETIMEDOUT") {
        throw new Error(`tailscale ${command} timed out. Finish logging in from the Tailscale app.`);
      }
      throw err;
    }
    // `up` can take some time to complete, checking status before it's done can report the device is still offline
    if (command === "up") await sleep(2000);
    refresh();
  }

  if (!state?.data) {
    return (
      <Widget.Status
        isLoading={!state}
        title={state?.offline ? "Tailscale Disconnected" : state ? "Tailscale Unavailable" : "Tailscale"}
        subtitle={state && !state.offline ? state.error.title : undefined}
        actions={
          <ActionPanel>
            {state?.offline && <Action title="Connect" icon={Icon.Plug} onAction={() => run("up")} />}
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
          </ActionPanel>
        }
      />
    );
  }

  const { hostname, ip, exitNode, tailnet, online, total, health } = state.data;
  const prefs = getPreferenceValues<Preferences.Widgets.ConnectionStatus>();
  const subtitle = [
    prefs.showHostname && hostname,
    prefs.showIP && ip,
    prefs.showExitNode && exitNode && `via ${exitNode}`,
    prefs.showTailnetName && tailnet,
    prefs.showOnlineCount && `${online} of ${total} devices online`,
  ]
    .filter(Boolean)
    .join(" · ");
  const warnings =
    prefs.showHealthWarnings && health.length > 0
      ? ` · ${health.length} ${health.length === 1 ? "warning" : "warnings"}`
      : "";

  return (
    <Widget.Status
      isLoading={false}
      title={`Tailscale Connected${warnings}`}
      subtitle={subtitle || undefined}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy IP Address" content={ip} />
          <Action.CopyToClipboard title="Copy Hostname" content={hostname} />
          {health.length > 0 && (
            <Action.CopyToClipboard title="Copy Health Warnings" icon={Icon.Warning} content={health.join("\n")} />
          )}
          <Action
            title="Open My Devices"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "my-devices", type: LaunchType.UserInitiated })}
          />
          <Action title="Disconnect" icon={Icon.Eject} onAction={() => run("down")} />
        </ActionPanel>
      }
    />
  );
}
