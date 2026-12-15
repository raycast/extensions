import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { tint } from "../lib/look";
import { Status } from "../lib/types";
import { formatHours, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

/** CPU, memory, disk and battery as Stats: a value each, and the rings side by side in Vitals' colors. */
export default function MacAtAGlance() {
  const { data: s, error, isLoading } = useLive<Status>(["status"], 3_000);
  const empty = (!s && emptyFor(error)) || { title: "No readings yet", subtitle: "Vitals is starting up" };
  const stale = Boolean(error && s);
  const open = (tab: string) => (
    <ActionPanel>
      <Action title="Open in Vitals" icon={Icon.AppWindow} onAction={() => openVitals(tab)} />
      <Action
        title="Check My Mac"
        icon={Icon.Heartbeat}
        onAction={() => launchCommand({ name: "check-my-mac", type: LaunchType.UserInitiated })}
      />
    </ActionPanel>
  );
  const cpu = s?.cpu?.percent_of_all_cores;
  const memory =
    s?.memory?.used_gb !== undefined && s.memory.total_gb ? s.memory.used_gb / s.memory.total_gb : undefined;
  const pressured = s?.memory?.pressure !== undefined && s.memory.pressure !== "normal";
  const diskUsed = s?.disk?.free_gb !== undefined && s.disk.total_gb ? 1 - s.disk.free_gb / s.disk.total_gb : undefined;
  const battery = s?.battery;
  const batteryLow = battery?.percent !== undefined && battery.percent <= 20 && !battery.plugged_in;
  return (
    <Widget.Stats isLoading={isLoading} actions={open("overview")}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {cpu !== undefined && (
        <Widget.Stats.Item
          id="cpu"
          title="CPU"
          value={`${Math.round(cpu)}%`}
          fraction={Math.min(1, cpu / 100)}
          color={tint("cpu")}
          isStale={stale}
          tooltip={[
            s?.cpu?.chip,
            s?.cpu?.load_average_1m !== undefined ? `load ${s.cpu.load_average_1m.toFixed(1)}` : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
          actions={open("cpu")}
        />
      )}
      {memory !== undefined && (
        <Widget.Stats.Item
          id="memory"
          title={pressured ? `Memory · ${s?.memory?.pressure}` : "Memory"}
          value={`${Math.round(memory * 100)}%`}
          fraction={memory}
          color={pressured ? Color.Orange : tint("memory")}
          isStale={stale}
          tooltip={`${s?.memory?.used_gb?.toFixed(1)} of ${s?.memory?.total_gb} GB in use`}
          actions={open("memory")}
        />
      )}
      {diskUsed !== undefined && (
        <Widget.Stats.Item
          id="disk"
          title="Disk free"
          value={`${Math.round(s?.disk?.free_gb ?? 0)} GB`}
          fraction={diskUsed}
          color={diskUsed > 0.9 ? Color.Orange : tint("disk")}
          isStale={stale}
          tooltip={`${Math.round(diskUsed * 100)}% of ${Math.round(s?.disk?.total_gb ?? 0)} GB used`}
          actions={open("disk")}
        />
      )}
      {battery?.percent !== undefined && (
        <Widget.Stats.Item
          id="battery"
          title={
            battery.charging
              ? "Charging"
              : battery.plugged_in
                ? "Plugged in"
                : battery.minutes_remaining !== undefined
                  ? `${formatHours(battery.minutes_remaining / 60)} left`
                  : "Battery"
          }
          value={`${Math.round(battery.percent)}%`}
          fraction={battery.percent / 100}
          color={batteryLow ? Color.Red : tint("battery")}
          isStale={stale}
          actions={open("battery")}
        />
      )}
    </Widget.Stats>
  );
}
