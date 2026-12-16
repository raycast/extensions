import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { tint } from "../lib/look";
import { History, Status } from "../lib/types";
import { formatWatts, openVitals } from "../lib/vitals";
import { emptyFor, startOfToday, useLive } from "../lib/widget";

/** Today, hour by hour from Vitals' history: CPU, memory, power and heat, each with where it is now. */
export default function Today() {
  const history = useLive<History>(["history", "day"], 300_000);
  const now = useLive<Status>(["status"], 5_000);
  const timeline = history.data?.timeline ?? [];
  const empty = (!history.data && emptyFor(history.error)) || {
    title: "No history yet today",
    subtitle: "Vitals keeps a reading every five minutes",
  };
  const start = startOfToday();
  const end = Date.now();
  const points = (pick: (h: (typeof timeline)[number]) => number | undefined) =>
    timeline.map((h) => ({ time: Date.parse(h.start), value: pick(h) ?? null }));
  const peak = (values: (number | undefined)[]) => Math.max(...values.filter((v): v is number => v !== undefined), 0);
  const actions = (tab: string) => (
    <ActionPanel>
      <Action title="Open History in Vitals" icon={Icon.AppWindow} onAction={() => openVitals(tab)} />
    </ActionPanel>
  );
  const s = now.data;
  return (
    <Widget.Charts isLoading={history.isLoading || now.isLoading} actions={actions("overview")}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {timeline.length > 0 && (
        <Widget.Charts.Item
          id="cpu"
          title="CPU"
          color={tint("cpu")}
          points={points((h) => h.cpu_average_percent)}
          start={start}
          end={end}
          min={0}
          max={100}
          accessories={[
            { text: s?.cpu?.percent_of_all_cores !== undefined ? `${Math.round(s.cpu.percent_of_all_cores)}%` : "" },
            { text: `peak ${peak(timeline.map((h) => h.cpu_peak_percent))}%` },
          ]}
          actions={actions("cpu")}
        />
      )}
      {timeline.length > 0 && (
        <Widget.Charts.Item
          id="memory"
          title="Memory"
          color={tint("memory")}
          points={points((h) => h.memory_average_gb)}
          start={start}
          end={end}
          min={0}
          max={s?.memory?.total_gb}
          accessories={[{ text: s?.memory?.used_gb !== undefined ? `${s.memory.used_gb.toFixed(1)} GB` : "" }]}
          actions={actions("memory")}
        />
      )}
      {timeline.length > 0 && (
        <Widget.Charts.Item
          id="power"
          title="Power"
          color={tint("power")}
          points={points((h) => h.power_average_watts)}
          start={start}
          end={end}
          min={0}
          accessories={[{ text: s?.power_watts !== undefined ? formatWatts(s.power_watts) : "" }]}
          actions={actions("battery")}
        />
      )}
      {timeline.length > 0 && (
        <Widget.Charts.Item
          id="heat"
          title="Hottest"
          color={tint("temperature")}
          points={points((h) => h.cpu_peak_celsius)}
          start={start}
          end={end}
          min={20}
          accessories={[{ text: s?.temperatures?.hottest_c !== undefined ? `${s.temperatures.hottest_c}°C` : "" }]}
          actions={actions("fans")}
        />
      )}
    </Widget.Charts>
  );
}
