import { useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { HakunaClient, TimerResponse } from "./hakuna-api";
import { parseTime, todayLocalDate } from "./duration";
import { getSettings } from "./settings";

const logError = (error: Error) => console.error(error);

export function timerStartDate(
  timer: TimerResponse | null | undefined,
): Date | undefined {
  const time = parseTime(timer?.start_time);
  if (!time) return undefined;
  const start = new Date();
  start.setHours(time.hours, time.minutes, 0, 0);
  return start;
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

  const entriesSeconds = useMemo(
    () =>
      (entries.data ?? []).reduce((sum, e) => sum + e.duration_in_seconds, 0),
    [entries.data],
  );

  const refresh = () => {
    overview.revalidate();
    timer.revalidate();
    entries.revalidate();
  };

  return {
    client,
    overview: overview.data,
    durationFormat: company.data?.duration_format ?? "hhmm",
    activeTimer: timer.data ?? undefined,
    timerStart: timerStartDate(timer.data),
    timeEntries: entries.data,
    entriesSeconds,
    isLoading:
      overview.isLoading ||
      company.isLoading ||
      timer.isLoading ||
      entries.isLoading,
    isStale: Boolean(timer.error || entries.error),
    refresh,
  };
}
