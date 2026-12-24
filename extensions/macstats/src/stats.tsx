import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import { batteryDetail, bytes, percent, rate, Stats } from "./system";
import { useStats } from "./use-stats";

const REFRESH_MS = 2000;
const ACTIVITY_MONITOR = "/System/Applications/Utilities/Activity Monitor.app";

/** `value` is a fraction for a progress ring; `text` replaces its percentage (network has no fraction). */
type Row = { title: string; icon: Icon; color: Color | string; value?: number; text?: string; detail: string };

function rows(stats: Stats): Row[] {
  const list: Row[] = [
    { title: "CPU", icon: Icon.MemoryChip, color: Color.Blue, value: stats.cpu, detail: `${stats.cores} cores` },
    {
      title: "Memory",
      icon: Icon.MemoryStick,
      color: Color.Purple,
      value: stats.memoryUsed / stats.memoryTotal,
      detail: `${bytes(stats.memoryUsed, 1024)} of ${bytes(stats.memoryTotal, 1024)}`,
    },
    {
      title: "Network",
      icon: Icon.Network,
      color: "#30B0C7",
      text: `↓ ${rate(stats.networkIn)}`,
      detail: `↑ ${rate(stats.networkOut)}`,
    },
    {
      title: "Disk",
      icon: Icon.HardDrive,
      color: Color.Orange,
      value: stats.diskUsed / stats.diskTotal,
      detail: `${bytes(stats.diskTotal - stats.diskUsed)} free of ${bytes(stats.diskTotal)}`,
    },
  ];
  if (stats.gpu !== undefined) {
    list.push({ title: "GPU", icon: Icon.Layers, color: "#FF2D55", value: stats.gpu, detail: "Graphics utilization" });
  }
  if (stats.battery) {
    list.push({
      title: "Battery",
      icon: stats.battery.status === "charging" ? Icon.BatteryCharging : Icon.Battery,
      color: Color.Green,
      value: stats.battery.level,
      detail: batteryDetail(stats.battery),
    });
  }
  return list;
}

function display(row: Row): string {
  return row.text ?? percent(row.value ?? 0);
}

export default function Command() {
  const { stats, error, isLoading } = useStats(REFRESH_MS);

  const summary = stats
    ? rows(stats)
        .map((r) => `${r.title}: ${display(r)} (${r.detail})`)
        .join("\n")
    : "";

  return (
    <List isLoading={isLoading}>
      {!stats && error && (
        <List.EmptyView icon={Icon.Warning} title="Couldn't Read System Stats" description={error.message} />
      )}
      {stats &&
        rows(stats).map((row) => (
          <List.Item
            key={row.title}
            icon={{ source: row.icon, tintColor: row.color }}
            title={row.title}
            subtitle={row.detail}
            accessories={[
              { text: display(row) },
              ...(row.value !== undefined ? [{ icon: getProgressIcon(row.value, row.color) }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Open title="Open Activity Monitor" target={ACTIVITY_MONITOR} icon={Icon.Gauge} />
                <Action.CopyToClipboard title="Copy Summary" content={summary} />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
