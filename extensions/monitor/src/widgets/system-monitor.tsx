import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  Sensor,
  formatTemperature,
  getSelection,
  readSensors,
} from "../lib/sensors";
import { Memory, cpuUsage, gb, readMemory, sampleCpu } from "../lib/system";

const REFRESH_MS = 2000;
// Temperature range drawn on a gauge: 30°C is empty, 100°C is full.
const TEMP_MIN = 30;
const TEMP_MAX = 100;

type Preferences = {
  layout?: "list" | "dial" | "ring";
  showCpu?: boolean;
  showMemory?: boolean;
  temperatureUnit?: "celsius" | "fahrenheit";
};

type Snapshot = { cpu: number; memory: Memory; temps: Sensor[] };

type Metric = {
  id: string;
  title: string;
  /** Longer text, kept out of list rows so titles are never cut: shown as a tooltip or gauge subtitle. */
  detail: string;
  value: string;
  fraction: number;
  color: Color;
  icon: Icon;
};

const loadColor = (fraction: number) =>
  fraction >= 0.9 ? Color.Red : fraction >= 0.7 ? Color.Orange : Color.Green;
const tempColor = (celsius: number) =>
  celsius >= 85 ? Color.Red : celsius >= 70 ? Color.Orange : Color.Green;

function buildMetrics(
  snapshot: Snapshot,
  prefs: Required<Preferences>,
): Metric[] {
  const metrics: Metric[] = [];
  if (prefs.showCpu) {
    metrics.push({
      id: "cpu",
      title: "CPU",
      detail: "CPU load",
      value: `${Math.round(snapshot.cpu * 100)}%`,
      fraction: snapshot.cpu,
      color: loadColor(snapshot.cpu),
      icon: Icon.ComputerChip,
    });
  }
  if (prefs.showMemory) {
    const { usedBytes, totalBytes, fraction } = snapshot.memory;
    metrics.push({
      id: "memory",
      title: "Memory",
      detail: `${gb(usedBytes)} of ${gb(totalBytes)} GB`,
      value: `${Math.round(fraction * 100)}%`,
      fraction,
      color: loadColor(fraction),
      icon: Icon.MemoryChip,
    });
  }
  for (const sensor of snapshot.temps) {
    metrics.push({
      id: sensor.id,
      title: sensor.name,
      detail: `${sensor.group} · ${formatTemperature(sensor.celsius, "celsius")} / ${formatTemperature(sensor.celsius, "fahrenheit")}`,
      value: formatTemperature(sensor.celsius, prefs.temperatureUnit),
      fraction: (sensor.celsius - TEMP_MIN) / (TEMP_MAX - TEMP_MIN),
      color: tempColor(sensor.celsius),
      icon: Icon.Temperature,
    });
  }
  return metrics;
}

export default function SystemMonitor() {
  const raw = getPreferenceValues<Preferences>();
  const prefs: Required<Preferences> = {
    layout: raw.layout ?? "list",
    showCpu: raw.showCpu ?? true,
    showMemory: raw.showMemory ?? true,
    temperatureUnit: raw.temperatureUnit ?? "celsius",
  };
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    let previous = sampleCpu();
    let timer: ReturnType<typeof setTimeout>;

    async function tick() {
      try {
        // Sampling both ends of a short window gives CPU load on the very first run.
        await new Promise((resolve) => setTimeout(resolve, 500));
        const current = sampleCpu();
        const [memory, selection, sensors] = await Promise.all([
          readMemory(),
          getSelection(),
          readSensors().catch(() => [] as Sensor[]),
        ]);
        if (cancelled) return;
        const temps = selection.flatMap(
          (id) => sensors.find((s) => s.id === id) ?? [],
        );
        setSnapshot({ cpu: cpuUsage(previous, current), memory, temps });
        setError(undefined);
        previous = current;
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
      if (!cancelled) timer = setTimeout(tick, REFRESH_MS);
    }

    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const metrics = snapshot ? buildMetrics(snapshot, prefs) : [];
  // An error must still complete the run, otherwise the refresh times out.
  const isLoading = snapshot === undefined && error === undefined;
  const emptyState = (
    <Widget.EmptyState
      title={error ? "Couldn't read system stats" : "Nothing to show"}
      subtitle={error ?? "Turn on CPU or Memory, or select temperature sensors"}
    />
  );
  const selectSensors = () =>
    launchCommand({
      name: "select-temperatures",
      type: LaunchType.UserInitiated,
    });
  const selectSensorsAction = (
    <ActionPanel>
      <Action
        title="Select Temperature Sensors"
        icon={Icon.Temperature}
        onAction={selectSensors}
      />
    </ActionPanel>
  );
  const cardActions = (
    <ActionPanel>
      <Action
        title="Select Temperature Sensors"
        icon={Icon.Temperature}
        onAction={selectSensors}
      />
      <Action.Open
        title="Open Activity Monitor"
        target="/System/Applications/Utilities/Activity Monitor.app"
      />
    </ActionPanel>
  );

  if (prefs.layout === "list") {
    return (
      <Widget.List
        isLoading={isLoading}
        layout={Widget.List.Layout.Rows}
        actions={cardActions}
      >
        {emptyState}
        {metrics.map((m) => (
          <Widget.List.Item
            key={m.id}
            id={m.id}
            title={m.title}
            icon={{ source: m.icon, tintColor: m.color }}
            accessories={[
              { text: { value: m.value, color: m.color }, tooltip: m.detail },
            ]}
            actions={selectSensorsAction}
          />
        ))}
      </Widget.List>
    );
  }

  return (
    <Widget.Gauges
      isLoading={isLoading}
      variant={
        prefs.layout === "ring"
          ? Widget.Gauges.Variant.Ring
          : Widget.Gauges.Variant.Dial
      }
      actions={cardActions}
    >
      {emptyState}
      {metrics.map((m) => (
        <Widget.Gauges.Item
          key={m.id}
          id={m.id}
          title={m.title}
          subtitle={m.detail}
          icon={{ source: m.icon, tintColor: m.color }}
          value={m.value}
          fraction={m.fraction}
          color={m.color}
          actions={selectSensorsAction}
        />
      ))}
    </Widget.Gauges>
  );
}
