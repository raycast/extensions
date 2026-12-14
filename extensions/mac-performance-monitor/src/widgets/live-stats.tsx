/**
 * Live Stats widget: the latest reading of each stat picked in the widget's
 * preferences, as a row of gauges. Refreshes on the "Live Refresh Cadence" while
 * the card is visible. Clicking a gauge opens the matching Stats command
 */

import { Color, getPreferenceValues, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { openCommandActions } from "../components/Actions";
import { widgetNotice } from "../components/Notices";
import { MonitorStatus, readMonitorStatus } from "../data/monitorStatus";
import { getLatestSnapshot } from "../data/queries";
import { SystemSnapshot } from "../data/types";
import { cadenceToMs, usePolling } from "../hooks/usePolling";
import { formatBytes, formatPercent, formatTemp } from "../utils/formatting";

/** What one refresh reads: no snapshot when the app is too old or not running */
interface LiveStatsData {
  status: MonitorStatus;
  snapshot: SystemSnapshot | null;
}

async function loadLiveStats(): Promise<LiveStatsData> {
  const status = await readMonitorStatus();
  if (status.table === null) {
    return { status: status, snapshot: null };
  }
  const snapshot = await getLatestSnapshot();
  return { status: status, snapshot: snapshot };
}

/** How full a gauge is and the text beside it */
interface GaugeReading {
  fraction: number | undefined; // undefined draws an empty gauge
  value: string;
}

/** A percentage reading (0 to 100). The app writes NULL when it did not take one */
function percentReading(percent: number | null): GaugeReading {
  if (percent === null) {
    return { fraction: undefined, value: "No reading" };
  }
  return { fraction: percent / 100, value: formatPercent(percent, 0) };
}

/** A temperature, drawn on the same 0 to 100 °C scale as the charts */
function temperatureReading(celsius: number | null): GaugeReading {
  if (celsius === null) {
    return { fraction: undefined, value: "No reading" };
  }
  return { fraction: Math.min(1, celsius / 100), value: formatTemp(celsius) };
}

/** Memory pressure colors, on the same bands as the dashboard's warning pills */
function pressureColor(snapshot: SystemSnapshot): Color {
  if (snapshot.pressurePercent >= 67 || snapshot.pressureLevel === 4) {
    return Color.Red;
  }
  if (snapshot.pressurePercent >= 34 || snapshot.pressureLevel === 2) {
    return Color.Orange;
  }
  return Color.Green;
}

export default function LiveStats() {
  const prefs = getPreferenceValues<Preferences.Widgets.LiveStats>();

  // The card shows a failed refresh itself (see widgetNotice), so no failure toast
  const loader = usePromise(loadLiveStats, [], { onError: () => {} });
  usePolling(loader.revalidate, cadenceToMs(prefs.refreshCadence));

  // Loading only until the first result (data or an error) arrives. The first render
  // with isLoading false completes the widget's run
  if (loader.data === undefined && loader.error === undefined) {
    return <Widget.Gauges isLoading={true} />;
  }
  let status: MonitorStatus | undefined = undefined;
  if (loader.data !== undefined) {
    status = loader.data.status;
  }
  const notice = widgetNotice(status, loader.error);
  if (notice !== null || loader.data === undefined) {
    return notice;
  }

  const s = loader.data.snapshot;
  if (s === null) {
    return (
      <Widget.Gauges isLoading={false}>
        <Widget.EmptyState
          title="Nothing recorded yet"
          subtitle="Mac Performance Monitor hasn't recorded anything yet."
        />
      </Widget.Gauges>
    );
  }

  const pressure = percentReading(s.pressurePercent);
  const cpu = percentReading(s.cpuLoad * 100);
  const cpuTemp = temperatureReading(s.cpuDieTemp);
  const gpu = percentReading(s.gpuPercent);
  const gpuTemp = temperatureReading(s.gpuDieTemp);

  const anySelected =
    prefs.showMemoryPressure ||
    prefs.showSwap ||
    prefs.showCpu ||
    prefs.showCpuTemp ||
    prefs.showGpu ||
    prefs.showGpuTemp;

  //* Gauges in the same order as the preferences
  return (
    <Widget.Gauges isLoading={false} actions={openCommandActions("dashboard", "Performance Dashboard")}>
      {!anySelected && (
        <Widget.EmptyState title="No stats selected" subtitle="Pick stats in the widget's preferences." />
      )}
      {prefs.showMemoryPressure && (
        <Widget.Gauges.Item
          id="memory-pressure"
          title="Memory Pressure"
          fraction={pressure.fraction}
          value={pressure.value}
          color={pressureColor(s)}
          actions={openCommandActions("memory", "Memory Stats")}
        />
      )}
      {prefs.showSwap && (
        <Widget.Gauges.Item
          id="swap"
          title="Swap Used"
          fraction={1} // Swap has no maximum, so its ring is always drawn full to look pretty & colorful
          value={formatBytes(s.swapUsed)}
          color={Color.Blue}
          actions={openCommandActions("memory", "Memory Stats")}
        />
      )}
      {prefs.showCpu && (
        <Widget.Gauges.Item
          id="cpu"
          title="CPU"
          fraction={cpu.fraction}
          value={cpu.value}
          color={Color.Purple}
          actions={openCommandActions("cpu", "CPU Stats")}
        />
      )}
      {prefs.showCpuTemp && (
        <Widget.Gauges.Item
          id="cpu-temp"
          title="CPU Temp"
          fraction={cpuTemp.fraction}
          value={cpuTemp.value}
          color={Color.Red}
          actions={openCommandActions("energy", "Power & Thermals Stats")}
        />
      )}
      {prefs.showGpu && (
        <Widget.Gauges.Item
          id="gpu"
          title="GPU"
          fraction={gpu.fraction}
          value={gpu.value}
          color={Color.Green}
          actions={openCommandActions("gpu", "GPU Stats")}
        />
      )}
      {prefs.showGpuTemp && (
        <Widget.Gauges.Item
          id="gpu-temp"
          title="GPU Temp"
          fraction={gpuTemp.fraction}
          value={gpuTemp.value}
          color={Color.Orange}
          actions={openCommandActions("energy", "Power & Thermals Stats")}
        />
      )}
    </Widget.Gauges>
  );
}
