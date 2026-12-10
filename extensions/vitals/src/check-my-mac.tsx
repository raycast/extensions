import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError, measuredText } from "./lib/components";
import { appIcon, glyph, ring, tint, Reading } from "./lib/look";
import { Status, WhatsWrong } from "./lib/types";
import {
  folderName,
  formatHours,
  formatMemory,
  formatPercent,
  formatRate,
  formatWatts,
  openVitals,
  quitThroughVitals,
  showInVitals,
  vitals,
} from "./lib/vitals";

/** A reading's figure, with an exact ring of how full it is, in Vitals' colour for it. */
function figure(value: string, share: number, reading: Reading): List.Item.Accessory {
  return { icon: ring(share, tint(reading)), text: { value, color: Color.PrimaryText } };
}

function fansText(fans?: { rpm?: number }[]): string | undefined {
  if (!fans?.length) return undefined;
  if (fans.every((fan) => !fan.rpm)) return "fans off";
  return `fans ${fans.map((fan) => `${fan.rpm} rpm`).join(", ")}`;
}

export default function CheckMyMacCommand() {
  const status = usePromise(() => vitals<Status>(["status"]));
  const wrong = usePromise(() => vitals<WhatsWrong>(["whats-wrong"]));
  const error = status.error ?? wrong.error;
  const retry = () => {
    status.revalidate();
    wrong.revalidate();
  };
  if (error && !status.data) {
    return (
      <List>
        <VitalsError error={error} onRetry={retry} />
      </List>
    );
  }
  const s = status.data;
  const w = wrong.data;
  const memoryShare = s?.memory?.used_gb && s.memory.total_gb ? s.memory.used_gb / s.memory.total_gb : 0;
  const diskUsed = s?.disk?.total_gb && s.disk.free_gb !== undefined ? 1 - s.disk.free_gb / s.disk.total_gb : 0;
  const actions = (tab?: string) => (
    <ActionPanel>
      <Action title="Open in Vitals" icon={Icon.AppWindow} onAction={() => openVitals(tab)} />
      <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={retry} />
    </ActionPanel>
  );

  return (
    <List isLoading={status.isLoading || wrong.isLoading} searchBarPlaceholder="Filter readings">
      {s && (
        <List.Section title="Now" subtitle={measuredText(s.measured_seconds_ago)}>
          {s.cpu && (
            <List.Item
              title="CPU"
              icon={glyph("cpu")}
              subtitle={s.cpu.chip}
              accessories={[
                { text: s.cpu.load_average_1m !== undefined ? `load ${s.cpu.load_average_1m.toFixed(1)}` : undefined },
                figure(formatPercent(s.cpu.percent_of_all_cores), (s.cpu.percent_of_all_cores ?? 0) / 100, "cpu"),
              ]}
              actions={actions("cpu")}
            />
          )}
          {s.memory && (
            <List.Item
              title="Memory"
              icon={glyph("memory")}
              subtitle={s.memory.swap_used_gb ? `${s.memory.swap_used_gb.toFixed(1)} GB in swap` : undefined}
              accessories={[
                ...(s.memory.pressure && s.memory.pressure !== "normal"
                  ? [{ tag: { value: `pressure ${s.memory.pressure}`, color: Color.Orange } }]
                  : []),
                figure(`${s.memory.used_gb?.toFixed(1)} of ${s.memory.total_gb} GB`, memoryShare, "memory"),
              ]}
              actions={actions("memory")}
            />
          )}
          {s.gpu && (
            <List.Item
              title="GPU"
              icon={glyph("gpu")}
              accessories={[figure(formatPercent(s.gpu.percent), (s.gpu.percent ?? 0) / 100, "gpu")]}
              actions={actions("gpu")}
            />
          )}
          {s.temperatures && (
            <List.Item
              title="Temperature"
              icon={glyph("temperature")}
              subtitle={fansText(s.fans)}
              accessories={[
                ...((s.temperatures.hottest_c ?? 0) >= 95
                  ? [{ tag: { value: "running hot", color: Color.Orange } }]
                  : []),
                {
                  text: {
                    value: `${s.temperatures.cpu_c ?? s.temperatures.hottest_c ?? "–"} °C`,
                    color: Color.PrimaryText,
                  },
                  tooltip: "CPU",
                },
              ]}
              actions={actions("fans")}
            />
          )}
          {s.disk && (
            <List.Item
              title="Disk"
              icon={glyph("disk")}
              subtitle={`${formatRate(s.disk.read_mb_per_s)} read · ${formatRate(s.disk.write_mb_per_s)} written`}
              accessories={[
                ...(diskUsed > 0.9 ? [{ tag: { value: "nearly full", color: Color.Orange } }] : []),
                figure(`${Math.round(s.disk.free_gb ?? 0)} GB free`, diskUsed, "disk"),
              ]}
              actions={actions("disk")}
            />
          )}
          {s.network && (
            <List.Item
              title="Network"
              icon={glyph("network")}
              accessories={[
                { text: `↓ ${formatRate(s.network.download_mb_per_s)}`, tooltip: "Download" },
                {
                  text: { value: `↑ ${formatRate(s.network.upload_mb_per_s)}`, color: Color.PrimaryText },
                  tooltip: "Upload",
                },
              ]}
              actions={actions("network")}
            />
          )}
          {s.battery && (
            <List.Item
              title="Battery"
              icon={glyph("battery", s.battery.charging ? Icon.BatteryCharging : Icon.Battery)}
              subtitle={
                s.battery.charging
                  ? "charging"
                  : s.battery.plugged_in
                    ? "plugged in"
                    : s.battery.minutes_remaining
                      ? `${formatHours(s.battery.minutes_remaining / 60)} left`
                      : undefined
              }
              accessories={[
                {
                  icon: ring(
                    (s.battery.percent ?? 0) / 100,
                    (s.battery.percent ?? 100) <= 20 ? Color.Red : tint("battery"),
                  ),
                  text: { value: `${s.battery.percent}%`, color: Color.PrimaryText },
                },
              ]}
              actions={actions("battery")}
            />
          )}
          {s.power_watts !== undefined && (
            <List.Item
              title="Power"
              icon={glyph("power")}
              subtitle="the whole Mac"
              accessories={[{ text: { value: formatWatts(s.power_watts), color: Color.PrimaryText } }]}
              actions={actions("battery")}
            />
          )}
        </List.Section>
      )}
      {w && (
        <List.Section
          title="Worth a look"
          subtitle={(() => {
            const count = (w.noticed?.length ?? 0) + (w.idle_servers?.length ?? 0) + (w.keeping_mac_awake?.length ?? 0);
            return count ? `${count} thing${count === 1 ? "" : "s"}` : undefined;
          })()}
        >
          {(w.noticed ?? []).map((notice, index) => (
            <List.Item
              key={`notice-${index}`}
              title={notice.what}
              subtitle={notice.currently}
              icon={{ source: Icon.Dot, tintColor: notice.still_happening ? Color.Yellow : Color.SecondaryText }}
              accessories={[{ text: notice.when_noticed }]}
              actions={actions()}
            />
          ))}
          {(w.idle_servers ?? []).map((server) => (
            <List.Item
              key={`idle-${server.pid}`}
              title={server.project ? folderName(server.project) : server.name}
              subtitle={`idle ${server.name}${server.running_hours ? `, started ${formatHours(server.running_hours)} ago` : ""}`}
              icon={{ source: Icon.Hourglass, tintColor: Color.Yellow }}
              accessories={[
                ...(server.ports?.length ? [{ text: `:${server.ports[0]}` }] : []),
                { text: { value: formatMemory(server.memory_mb), color: Color.PrimaryText } },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title="Stop"
                    icon={Icon.Stop}
                    style={Action.Style.Destructive}
                    onAction={async () =>
                      (await quitThroughVitals({ pid: server.pid }, `${server.name} (${server.pid})`)) && retry()
                    }
                  />
                  <Action title="Open in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("projects")} />
                </ActionPanel>
              }
            />
          ))}
          {(w.keeping_mac_awake ?? []).map((awake) => (
            <List.Item
              key={`awake-${awake.app}`}
              title={`${awake.app} is keeping the Mac awake`}
              subtitle={awake.reasons?.join(", ")}
              icon={appIcon(awake.app, undefined, { source: Icon.Sun, tintColor: Color.Orange })}
              accessories={[{ text: awake.held_minutes ? formatHours(awake.held_minutes / 60) : undefined }]}
              actions={
                <ActionPanel>
                  <Action title="Show in Vitals" icon={Icon.AppWindow} onAction={() => showInVitals(awake.app)} />
                </ActionPanel>
              }
            />
          ))}
          {!w.noticed?.length && !w.idle_servers?.length && !w.keeping_mac_awake?.length && (
            <List.Item
              title="Nothing to report"
              icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
              actions={actions()}
            />
          )}
        </List.Section>
      )}
    </List>
  );
}
