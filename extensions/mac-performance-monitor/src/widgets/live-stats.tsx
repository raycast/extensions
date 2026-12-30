/**
 * Live Stats widget: the latest reading of each stat picked in the widget's
 * preferences, as a row of gauges. Refreshes on the "Live Refresh Cadence" while
 * the card is visible. Clicking a gauge opens the matching Stats command
 */

import { Color, getPreferenceValues, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactElement } from "react";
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

/** Builds the enabled gauge items in the same order as the preferences */
function buildGauges(s: SystemSnapshot, prefs: Preferences.Widgets.LiveStats): ReactElement[] {
  const pressure = percentReading(s.pressurePercent);
  const cpu = percentReading(s.cpuLoad * 100);
  const cpuTemp = temperatureReading(s.cpuDieTemp);
  const gpu = percentReading(s.gpuPercent);
  const gpuTemp = temperatureReading(s.gpuDieTemp);

  const items: ReactElement[] = [];
  if (prefs.showMemoryPressure) {
    items.push(
      <Widget.Gauges.Item
        key="memory-pressure"
        id="memory-pressure"
        title="Memory Pressure"
        fraction={pressure.fraction}
        value={pressure.value}
        color={pressureColor(s)}
        actions={openCommandActions("memory", "Memory Stats")}
      />,
    );
  }
  if (prefs.showSwap) {
    items.push(
      <Widget.Gauges.Item
        key="swap"
        id="swap"
        title="Swap Used"
        fraction={1} // Swap has no maximum, so its ring is always drawn full to look pretty & colorful
        value={formatBytes(s.swapUsed)}
        color={Color.Blue}
        actions={openCommandActions("memory", "Memory Stats")}
      />,
    );
  }
  if (prefs.showCpu) {
    items.push(
      <Widget.Gauges.Item
        key="cpu"
        id="cpu"
        title="CPU"
        fraction={cpu.fraction}
        value={cpu.value}
        color={Color.Purple}
        actions={openCommandActions("cpu", "CPU Stats")}
      />,
    );
  }
  if (prefs.showCpuTemp) {
    items.push(
      <Widget.Gauges.Item
        key="cpu-temp"
        id="cpu-temp"
        title="CPU Temp"
        fraction={cpuTemp.fraction}
        value={cpuTemp.value}
        color={Color.Red}
        actions={openCommandActions("energy", "Power & Thermals Stats")}
      />,
    );
  }
  if (prefs.showGpu) {
    items.push(
      <Widget.Gauges.Item
        key="gpu"
        id="gpu"
        title="GPU"
        fraction={gpu.fraction}
        value={gpu.value}
        color={Color.Green}
        actions={openCommandActions("gpu", "GPU Stats")}
      />,
    );
  }
  if (prefs.showGpuTemp) {
    items.push(
      <Widget.Gauges.Item
        key="gpu-temp"
        id="gpu-temp"
        title="GPU Temp"
        fraction={gpuTemp.fraction}
        value={gpuTemp.value}
        color={Color.Orange}
        actions={openCommandActions("energy", "Power & Thermals Stats")}
      />,
    );
  }
  return items;
}

export default function LiveStats() {
  const prefs = getPreferenceValues<Preferences.Widgets.LiveStats>();

  // The card shows a failed refresh itself (see widgetNotice), so no failure toast
  const loader = usePromise(loadLiveStats, [], { onError: () => {} });
  usePolling(loader.revalidate, cadenceToMs(prefs.refreshCadence));

  const cardActions = openCommandActions("dashboard", "Performance Dashboard");
  const hasResult = loader.data !== undefined || loader.error !== undefined;
  const notice = hasResult ? widgetNotice(loader.data?.status, loader.error) : null;
  const s = notice === null && loader.data !== undefined ? loader.data.snapshot : null;

  let emptyTitle = "Nothing recorded yet";
  let emptySubtitle: string | undefined = "Mac Performance Monitor hasn't recorded anything yet.";
  let actions = cardActions;
  if (notice !== null) {
    emptyTitle = notice.title;
    emptySubtitle = notice.subtitle;
    actions = notice.actions;
  } else if (s !== null) {
    emptyTitle = "No stats selected";
    emptySubtitle = "Pick stats in the widget's preferences.";
  }

  const gauges = s !== null ? buildGauges(s, prefs) : [];

  return (
    <Widget.Gauges isLoading={loader.isLoading} actions={actions}>
      <Widget.EmptyState title={emptyTitle} subtitle={emptySubtitle} />
      {gauges}
    </Widget.Gauges>
  );
}
