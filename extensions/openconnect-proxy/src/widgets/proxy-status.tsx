import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { formatSpeed } from "../status-panel";
import { openManager, useProxy } from "../proxy";

const states = {
  connected: { text: "Online", color: Color.Green },
  saved: { text: "Offline", color: Color.SecondaryText },
  degraded: { text: "No Proxy", color: Color.Red },
};

export default function ProxyStatus() {
  const { status, label, operation, traffic, sampling, active, saved, busy, perform, refresh } = useProxy();
  const title = active ? "Disconnect" : saved ? "Connect" : "Sign In";
  const toggle = () => (active ? perform("stop") : openManager(saved));
  const actions = (
    <ActionPanel>
      {!busy && !status?.error && <Action title={title} icon={Icon.Power} onAction={toggle} />}
      <Action title="Manage OpenConnect Proxy" icon={Icon.Gear} onAction={() => openManager()} />
      <Action title="Refresh Status" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );

  // The narrowest widget fits three single-line rows.
  const needsLogin = status?.state === "empty";
  const row =
    !status || status.state === "error" || status.state === "empty"
      ? undefined
      : busy || status.state === "connecting"
        ? { text: operation === "stop" ? "Stopping…" : "Starting…", color: Color.Orange }
        : states[status.state];
  const speed = traffic.at(-1);
  const hint = busy ? label : title;
  return (
    <Widget.List layout="rows" isLoading={!status || sampling} actions={actions}>
      <Widget.EmptyState
        title={!status ? "Checking Status…" : needsLogin ? "Sign In Required" : "Status Unavailable"}
        subtitle={
          !status ? undefined : needsLogin ? "Connect with the current settings" : "Refresh or open the manager"
        }
      />
      {row && (
        <>
          <Widget.List.Item
            title="OpenConnect"
            icon={{ source: "link-outline.svg", tintColor: row.color }}
            accessories={[{ text: { value: row.text, color: row.color }, tooltip: hint }]}
          />
          <Widget.List.Item
            title="Download"
            icon={{ source: Icon.ArrowDown, tintColor: Color.Green }}
            accessories={[{ text: formatSpeed(speed?.down) }]}
          />
          <Widget.List.Item
            title="Upload"
            icon={{ source: Icon.ArrowUp, tintColor: Color.Blue }}
            accessories={[{ text: formatSpeed(speed?.up) }]}
          />
        </>
      )}
    </Widget.List>
  );
}
