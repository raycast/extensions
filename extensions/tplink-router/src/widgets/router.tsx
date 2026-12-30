import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  LaunchType,
  launchCommand,
  showHUD,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactNode } from "react";
import { getStatus } from "../lib/api";
import { formatBytes, formatDuration, isInternetOnline, isMainWifi, wifiLabel } from "../lib/format";
import { displayMac } from "../lib/net";
import { withRouter } from "../lib/session";

type Row = "internet" | "wifi" | "load" | "devices" | "busiest" | "dns" | "mac" | "none";

/** "Hlopushka 3000" and "Hlopushka 3000 5G" become "Hlopushka 3000 +5G", so long names still fit. */
export function wifiNames(names: string[]): string {
  const [first, ...rest] = names;
  if (!first) return "";
  const extra = rest.map((name) =>
    name.startsWith(first) ? `+${name.slice(first.length).trim() || "5G"}` : `· ${name}`,
  );
  return [first, ...extra].join(" ");
}

const percent = (value?: number) => (value === undefined ? "–" : `${Math.round(value <= 1 ? value * 100 : value)}%`);

function open(name: string, page?: string) {
  return launchCommand({ name, type: LaunchType.UserInitiated, context: page ? { page } : undefined }).catch(
    (error: Error) => showHUD(`Could not open: ${error.message}`),
  );
}

async function copy(label: string, value?: string) {
  if (!value) return;
  await Clipboard.copy(value);
  await showHUD(`Copied ${label}`);
}

/**
 * The router at a glance, in rows the user orders in the widget's settings. Each row leads with the value
 * itself, since narrow cards cut the end of a row. Refreshes without signing you out of the web interface.
 */
export default function RouterWidget() {
  const preferences = getPreferenceValues<Preferences.Widgets.Router>();
  // The extension's own settings come along too, so read the six row settings by name.
  const order = [
    ...new Set([1, 2, 3, 4, 5, 6].map((i) => (preferences as Record<string, unknown>)[`row${i}`] as Row | undefined)),
  ].filter((row): row is Exclude<Row, "none"> => Boolean(row) && row !== "none");
  const { data, error, isLoading } = usePromise(() => withRouter(getStatus, { takeOver: false }));

  const raw = data?.raw ?? {};
  const text = (key: string) => (raw[key] === undefined || raw[key] === null ? "" : String(raw[key]));
  const realIp = (key: string) => (text(key) && text(key) !== "0.0.0.0" ? text(key) : undefined);

  const item = (
    id: Row,
    icon: Icon | string,
    hint: string,
    title: string,
    action: ReactNode,
    extra: Partial<Widget.List.Item.Props> = {},
  ) => (
    <Widget.List.Item
      key={id}
      id={id}
      icon={{ value: { source: icon, tintColor: Color.PrimaryText }, tooltip: hint }}
      title={title}
      actions={<ActionPanel>{action}</ActionPanel>}
      {...(extra as object)}
    />
  );

  const rows: Record<Exclude<Row, "none">, () => ReactNode> = {
    internet: () => {
      const online = isInternetOnline(data!.internetStatus) ?? Boolean(data!.wanIp);
      return item(
        "internet",
        online ? Icon.Globe : Icon.XMarkCircle,
        online ? "Internet is online. Click to copy the public IP address" : "Internet is offline",
        online ? (data!.wanIp ?? "Online") : "Offline",
        <>
          <Action
            title="Copy Public IP Address"
            icon={Icon.Clipboard}
            onAction={() => copy("Public IP Address", data!.wanIp)}
          />
          <Action title="Open Status" icon={Icon.Heartbeat} onAction={() => open("router-status")} />
        </>,
      );
    },
    wifi: () => {
      // Every main Wi-Fi radio the router reports: 2.4, 5, a second 5 and 6 GHz.
      const bands = data!.wifiForms.filter((w) => isMainWifi(w.form));
      const name = (form: string) => text(`${form}_ssid`);
      const on = bands.filter((w) => w.enabled);
      const off = bands.filter((w) => !w.enabled);
      const details = bands.map((w) => `${wifiLabel(w.form)}: ${name(w.form)} (${w.enabled ? "on" : "off"})`);
      return item(
        "wifi",
        Icon.Wifi,
        `${details.join("\n")}\nClick to open Wireless`,
        [wifiNames(on.map((w) => name(w.form))), ...off.map((w) => `${wifiLabel(w.form)} off`)]
          .filter(Boolean)
          .join(" · ") || "Wi-Fi off",
        <Action title="Open Wireless" icon={Icon.Wifi} onAction={() => open("wireless")} />,
      );
    },
    load: () =>
      // The router reports no uptime (neither does its web interface), so this row shows its load.
      item(
        "load",
        Icon.Gauge,
        `${data!.wanUptime ? `Internet up ${formatDuration(data!.wanUptime)}. ` : ""}Click to open Status`,
        [
          data!.wanUptime ? `Up ${formatDuration(data!.wanUptime)}` : undefined,
          `CPU ${percent(data!.cpuUsage)}`,
          `Mem ${percent(data!.memUsage)}`,
        ]
          .filter(Boolean)
          .join(" · "),
        <Action title="Open Status" icon={Icon.Heartbeat} onAction={() => open("router-status")} />,
      ),
    devices: () =>
      item(
        "devices",
        Icon.Devices,
        "Click to open Connected Devices",
        `${data!.wiredTotal} wired · ${data!.wifiTotal} Wi-Fi · ${data!.guestTotal} guest`,
        <Action title="Open Connected Devices" icon={Icon.Devices} onAction={() => open("router-status", "devices")} />,
      ),
    busiest: () => {
      const top = [...data!.devices]
        .filter((d) => d.active && (d.downSpeed ?? 0) + (d.upSpeed ?? 0) > 0)
        .sort((a, b) => (b.downSpeed ?? 0) + (b.upSpeed ?? 0) - (a.downSpeed ?? 0) - (a.upSpeed ?? 0))[0];
      return item(
        "busiest",
        Icon.ArrowDownCircle,
        "The device using the most bandwidth now. Click to open Connected Devices",
        top
          ? `${top.hostname || top.ip || displayMac(top.mac)} ↓${formatBytes(top.downSpeed ?? 0)}/s ↑${formatBytes(top.upSpeed ?? 0)}/s`
          : "No traffic right now",
        <Action title="Open Connected Devices" icon={Icon.Devices} onAction={() => open("router-status", "devices")} />,
      );
    },
    dns: () => {
      const primary = realIp("wan_ipv4_pridns");
      const secondary = realIp("wan_ipv4_snddns");
      return item(
        "dns",
        Icon.MagnifyingGlass,
        "Click to copy the primary DNS; the secondary is in the actions",
        [primary, secondary].filter(Boolean).join(" · ") || "No DNS",
        <>
          <Action title="Copy Primary DNS" icon={Icon.Clipboard} onAction={() => copy("Primary DNS", primary)} />
          <Action title="Copy Secondary DNS" icon={Icon.Clipboard} onAction={() => copy("Secondary DNS", secondary)} />
        </>,
      );
    },
    mac: () => {
      const mac = displayMac(text("wan_macaddr"));
      return item(
        "mac",
        Icon.Fingerprint,
        "The router's internet MAC address. Click to copy it",
        mac || "Unknown",
        <Action
          title="Copy Internet MAC Address"
          icon={Icon.Clipboard}
          onAction={() => copy("Internet MAC Address", mac)}
        />,
      );
    },
  };

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Open Status" icon={Icon.Heartbeat} onAction={() => open("router-status")} />
        </ActionPanel>
      }
    >
      {data && order.map((row) => rows[row]())}
      <Widget.EmptyState
        title={error ? "Router Unreachable" : "No Rows Chosen"}
        subtitle={error ? error.message : "Pick what each row shows in the widget's settings."}
      />
    </Widget.List>
  );
}
