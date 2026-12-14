/**
 * History Charts widget: one line chart per stat picked in the widget's preferences,
 * over the picked time range. Refreshes on the "Live Refresh Cadence" while visible
 */

import { Color, getPreferenceValues, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { openCommandActions } from "../components/Actions";
import { widgetNotice } from "../components/Notices";
import { readRecordingSettings, RecordingSettings } from "../data/appSettings";
import { MonitorStatus, readMonitorStatus } from "../data/monitorStatus";
import { getSystemHistory } from "../data/queries";
import { rangeSeconds, rangesWithin, startingRange } from "../data/ranges";
import { SystemHistoryPoint } from "../data/types";
import { cadenceToMs, usePolling } from "../hooks/usePolling";
import { formatPercent, formatTemp } from "../utils/formatting";

/** What one refresh reads: the history is empty when the app is too old or not running */
interface HistoryData {
  status: MonitorStatus;
  history: SystemHistoryPoint[];
}

async function loadHistory(windowSeconds: number, rawIntervalSeconds: number): Promise<HistoryData> {
  const status = await readMonitorStatus();
  if (status.table === null) {
    return { status: status, history: [] };
  }
  const history = await getSystemHistory(windowSeconds, rawIntervalSeconds);
  return { status: status, history: history };
}

/** Everything one chart needs */
interface ChartDefinition {
  id: string;
  title: string;
  isShown: boolean;
  color: Color;
  value: (point: SystemHistoryPoint) => number; // the stat this chart plots
  format: (value: number) => string; // the latest value beside the title
  min: number;
  max: number | undefined; // undefined scales to the highest point
  command: string; // the command a click opens
  commandTitle: string;
}

function formatMbPerSecond(value: number): string {
  return value.toFixed(1) + " MB/s";
}

function formatWholePercent(value: number): string {
  return formatPercent(value, 0);
}

export default function HistoryCharts() {
  const prefs = getPreferenceValues<Preferences.Widgets.HistoryCharts>();

  // The app's settings are read once, when the widget starts
  const settingsRef = useRef<RecordingSettings | null>(null);
  if (settingsRef.current === null) {
    settingsRef.current = readRecordingSettings();
  }
  const settings = settingsRef.current;
  const range = startingRange(prefs.range, rangesWithin(settings.rawRetentionSeconds));

  // The card shows a failed refresh itself (see widgetNotice), so no failure toast
  const loader = usePromise(loadHistory, [rangeSeconds(range), settings.rawIntervalSeconds], {
    onError: () => {},
  });
  usePolling(loader.revalidate, cadenceToMs(prefs.refreshCadence));

  // Loading only until the first result (data or an error) arrives
  if (loader.data === undefined && loader.error === undefined) {
    return <Widget.Charts isLoading={true} />;
  }
  let status: MonitorStatus | undefined = undefined;
  if (loader.data !== undefined) {
    status = loader.data.status;
  }
  const notice = widgetNotice(status, loader.error);
  if (notice !== null || loader.data === undefined) {
    return notice;
  }

  const history = loader.data.history;
  const cardActions = openCommandActions("dashboard", "Performance Dashboard");
  if (history.length === 0) {
    return (
      <Widget.Charts isLoading={false} actions={cardActions}>
        <Widget.EmptyState title="No history yet" subtitle="Mac Performance Monitor hasn't recorded anything yet." />
      </Widget.Charts>
    );
  }

  //* Charts in the same order as the preferences
  const charts: ChartDefinition[] = [
    {
      id: "memory-pressure",
      title: "Memory Pressure",
      isShown: prefs.showMemoryPressure,
      color: Color.Blue,
      value: (p) => p.memoryPressure,
      format: formatWholePercent,
      min: 0,
      max: 100,
      command: "memory",
      commandTitle: "Memory Stats",
    },
    {
      id: "cpu",
      title: "CPU",
      isShown: prefs.showCpu,
      color: Color.Purple,
      value: (p) => p.cpuPercent,
      format: formatWholePercent,
      min: 0,
      max: 100,
      command: "cpu",
      commandTitle: "CPU Stats",
    },
    {
      id: "cpu-temp",
      title: "CPU Temp",
      isShown: prefs.showCpuTemp,
      color: Color.Red,
      value: (p) => p.cpuTemp,
      format: formatTemp,
      min: 0,
      max: 100,
      command: "energy",
      commandTitle: "Power & Thermals Stats",
    },
    {
      id: "gpu",
      title: "GPU",
      isShown: prefs.showGpu,
      color: Color.Green,
      value: (p) => p.gpuPercent,
      format: formatWholePercent,
      min: 0,
      max: 100,
      command: "gpu",
      commandTitle: "GPU Stats",
    },
    {
      id: "gpu-temp",
      title: "GPU Temp",
      isShown: prefs.showGpuTemp,
      color: Color.Orange,
      value: (p) => p.gpuTemp,
      format: formatTemp,
      min: 0,
      max: 100,
      command: "energy",
      commandTitle: "Power & Thermals Stats",
    },
    {
      id: "disk-read",
      title: "Disk Read",
      isShown: prefs.showDiskRead,
      color: Color.Magenta,
      value: (p) => p.diskReadMb,
      format: formatMbPerSecond,
      min: 0,
      max: undefined,
      command: "disk",
      commandTitle: "Disk Stats",
    },
    {
      id: "disk-write",
      title: "Disk Write",
      isShown: prefs.showDiskWrite,
      color: Color.Yellow,
      value: (p) => p.diskWriteMb,
      format: formatMbPerSecond,
      min: 0,
      max: undefined,
      command: "disk",
      commandTitle: "Disk Stats",
    },
  ];

  const shownCharts: ChartDefinition[] = [];
  for (const chart of charts) {
    if (chart.isShown) {
      shownCharts.push(chart);
    }
  }

  const latest = history[history.length - 1];

  return (
    <Widget.Charts isLoading={false} actions={cardActions}>
      {shownCharts.length === 0 && (
        <Widget.EmptyState title="No charts selected" subtitle="Pick charts in the widget's preferences." />
      )}
      {shownCharts.map((chart) => (
        <Widget.Charts.Item
          key={chart.id}
          id={chart.id}
          title={chart.title}
          color={chart.color}
          // Widget charts take times in milliseconds, the database stores seconds
          points={history.map((p) => ({ time: p.timestamp * 1000, value: chart.value(p) }))}
          min={chart.min}
          max={chart.max}
          accessories={[{ text: chart.format(chart.value(latest)), tooltip: "Latest" }]}
          actions={openCommandActions(chart.command, chart.commandTitle)}
        />
      ))}
    </Widget.Charts>
  );
}
