/**
 * The one React hook every command uses. It polls the database and hands the views
 * everything they draw: the latest snapshot, the chart history for the selected
 * range, the list of running apps, whether the app is running, and whether the
 * installed app is too old to read
 */

import { getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { readRecordingSettings, RecordingSettings } from "../data/appSettings";
import { groupProcesses, sortApps } from "../data/apps";
import { readMonitorStatus } from "../data/monitorStatus";
import { getActiveProcesses, getLatestSnapshot, getSystemHistory } from "../data/queries";
import { RangeOption, rangeSeconds, rangesWithin, startingRange } from "../data/ranges";
import { AppGroup, SortMetric, SystemHistoryPoint, SystemSnapshot, TimeRange } from "../data/types";
import { cadenceToMs, usePolling } from "./usePolling";

/** Everything one refresh produces */
interface LiveStats {
  outdatedVersion: string | null; // the installed version when it is too old, otherwise null
  isAppRunning: boolean;
  snapshot: SystemSnapshot | null;
  history: SystemHistoryPoint[];
  apps: AppGroup[];
}

/**
 * One refresh. The database is only read while a new enough app is running;
 * otherwise the views show the "update" or "not running" notice
 */
async function loadStats(
  windowSeconds: number,
  rawIntervalSeconds: number,
  sortMetric: SortMetric,
): Promise<LiveStats> {
  const status = await readMonitorStatus();
  if (status.table === null) {
    return { outdatedVersion: status.outdatedVersion, isAppRunning: false, snapshot: null, history: [], apps: [] };
  }

  const snapshot = await getLatestSnapshot();
  const history = await getSystemHistory(windowSeconds, rawIntervalSeconds);
  const processes = await getActiveProcesses();
  const apps = sortApps(groupProcesses(processes, status.table), sortMetric);
  return { outdatedVersion: null, isAppRunning: true, snapshot: snapshot, history: history, apps: apps };
}

/** What the views get back from useLiveStats */
export interface LiveStatsResult {
  snapshot: SystemSnapshot | null;
  history: SystemHistoryPoint[];
  apps: AppGroup[];
  range: TimeRange;
  setRange: (range: TimeRange) => void;
  availableRanges: RangeOption[];
  outdatedVersion: string | null;
  isAppRunning: boolean;
  isLoading: boolean; // true only until the first result (data or an error) arrives
  error: Error | undefined; // the error from the latest refresh, if it failed
  refresh: () => void;
}

export function useLiveStats(sortMetric: SortMetric): LiveStatsResult {
  const prefs = getPreferenceValues<Preferences>();

  // The app's settings are read once, when the view opens
  const settingsRef = useRef<RecordingSettings | null>(null);
  if (settingsRef.current === null) {
    settingsRef.current = readRecordingSettings();
  }
  const settings = settingsRef.current;
  const availableRanges = rangesWithin(settings.rawRetentionSeconds);
  const [range, setRange] = useState<TimeRange>(startingRange(prefs.defaultRange, availableRanges));

  // usePromise runs loadStats again whenever one of its arguments changes, keeps only
  // the newest result, and shows a failure toast (with Retry) when a refresh fails
  const loader = usePromise(loadStats, [rangeSeconds(range), settings.rawIntervalSeconds, sortMetric], {
    failureToastOptions: { title: "Could not read performance data" },
  });
  usePolling(loader.revalidate, cadenceToMs(prefs.refreshCadence));

  const result: LiveStatsResult = {
    snapshot: null,
    history: [],
    apps: [],
    range: range,
    setRange: setRange,
    availableRanges: availableRanges,
    outdatedVersion: null,
    isAppRunning: false,
    isLoading: loader.data === undefined && loader.error === undefined,
    error: loader.error,
    refresh: loader.revalidate,
  };
  if (loader.data !== undefined) {
    result.snapshot = loader.data.snapshot;
    result.history = loader.data.history;
    result.apps = loader.data.apps;
    result.outdatedVersion = loader.data.outdatedVersion;
    result.isAppRunning = loader.data.isAppRunning;
  }
  return result;
}
