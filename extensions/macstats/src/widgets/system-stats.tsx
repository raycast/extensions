import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { batteryDetail, bytes, percent, rate } from "../system";
import { useStats } from "../use-stats";

const GPU_COLOR = "#FF2D55";
const ACTIVITY_MONITOR = "/System/Applications/Utilities/Activity Monitor.app";

/** Numbers with concentric rings, outermost first: CPU, memory, disk, GPU, battery; network has no ring. */
export default function SystemStats() {
  const { stats, error, isLoading } = useStats();

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.Open title="Open Activity Monitor" target={ACTIVITY_MONITOR} icon={Icon.Gauge} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Couldn't read system stats" subtitle={error?.message} />
      {stats && (
        <>
          <Widget.Stats.Item
            title="CPU"
            value={percent(stats.cpu)}
            fraction={stats.cpu}
            color={Color.Blue}
            tooltip={`${stats.cores} cores`}
          />
          <Widget.Stats.Item
            title="Memory"
            value={percent(stats.memoryUsed / stats.memoryTotal)}
            fraction={stats.memoryUsed / stats.memoryTotal}
            color={Color.Purple}
            tooltip={`${bytes(stats.memoryUsed, 1024)} of ${bytes(stats.memoryTotal, 1024)}`}
          />
          <Widget.Stats.Item
            title="Disk free"
            value={`${Math.round((stats.diskTotal - stats.diskUsed) / 1e9)} GB`}
            fraction={stats.diskUsed / stats.diskTotal}
            color={Color.Orange}
            tooltip={`${percent(stats.diskUsed / stats.diskTotal)} used of ${bytes(stats.diskTotal)}`}
          />
          {stats.gpu !== undefined && (
            <Widget.Stats.Item title="GPU" value={percent(stats.gpu)} fraction={stats.gpu} color={GPU_COLOR} />
          )}
          {stats.battery && (
            <Widget.Stats.Item
              title={batteryLabel(stats.battery.status)}
              value={percent(stats.battery.level)}
              fraction={stats.battery.level}
              color={Color.Green}
              tooltip={batteryDetail(stats.battery)}
            />
          )}
          <Widget.Stats.Item
            title={`↑ ${rate(stats.networkOut)}`}
            value={`↓ ${rate(stats.networkIn)}`}
            tooltip={`Network: down ${rate(stats.networkIn)}, up ${rate(stats.networkOut)}`}
          />
        </>
      )}
    </Widget.Stats>
  );
}

function batteryLabel(status: string): string {
  if (status === "charging") return "Charging";
  if (status === "discharging") return "On battery";
  return "Plugged in";
}
