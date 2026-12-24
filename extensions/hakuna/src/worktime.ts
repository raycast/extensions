import { useEffect, useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { HakunaClient, TimerResponse } from "./hakuna-api";
import { todayLocalDate } from "./duration";
import { getSettings } from "./settings";

const VISIBLE_REFRESH_MS = 60 * 1000;
const logError = (error: Error) => console.error(error);

export function timerStartDate(
  timer: TimerResponse | null | undefined,
): Date | undefined {
  if (!timer?.date || !timer.start_time) return undefined;
  const [year, month, day] = timer.date.split("-").map(Number);
  const [hours, minutes, seconds] = timer.start_time.split(":").map(Number);
  const start = new Date(year, month - 1, day, hours, minutes, seconds || 0);
  return isNaN(start.getTime()) ? undefined : start;
}

export function elapsedSeconds(start: Date | undefined, nowMs: number): number {
  if (!start) return 0;
  return Math.max(0, Math.floor((nowMs - start.getTime()) / 1000));
}

export function useTodayWorktime() {
  const client = useMemo(() => new HakunaClient(getSettings().apiToken), []);

  const overview = useCachedPromise(() => client.getOverview(), [], {
    onError: logError,
  });
  const company = useCachedPromise(() => client.getCompany(), [], {
    onError: logError,
  });
  const timer = useCachedPromise(() => client.getTimer(), [], {
    onError: logError,
  });
  const entries = useCachedPromise(
    () => client.getTimeEntries(todayLocalDate()),
    [],
    { onError: logError },
  );

  const refresh = () => {
    overview.revalidate();
    timer.revalidate();
    entries.revalidate();
  };

  useEffect(() => {
    const handle = setInterval(refresh, VISIBLE_REFRESH_MS);
    return () => clearInterval(handle);
  }, []);

  const entriesSeconds = useMemo(
    () =>
      (entries.data ?? []).reduce((sum, e) => sum + e.duration_in_seconds, 0),
    [entries.data],
  );

  const isLoading =
    overview.isLoading ||
    company.isLoading ||
    timer.isLoading ||
    entries.isLoading;
  const hasError = Boolean(timer.error || entries.error);
  const hasData = timer.data !== undefined && entries.data !== undefined;

  return {
    client,
    overview: overview.data,
    hasOverviewError: Boolean(overview.error),
    durationFormat: company.data?.duration_format ?? "hhmm",
    activeTimer: timer.data ?? undefined,
    timerStart: timerStartDate(timer.data),
    timeEntries: entries.data,
    entriesSeconds,
    isLoading,
    hasEntriesError: Boolean(entries.error),
    hasTimerError: Boolean(timer.error),
    isTimerMissing: Boolean(timer.error) && timer.data === undefined,
    loadFailed: hasError && !hasData && !isLoading,
    refresh,
  };
}
