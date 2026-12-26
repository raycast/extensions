import { Color, Widget } from "@raycast/api";
import { formatDuration, formatOvertime } from "../duration";
import { useNow } from "../use-now";
import { elapsedSeconds, useTodayWorktime } from "../worktime";
import { WorktimeActions } from "./worktime-actions";

const ONE_MINUTE_MS = 60 * 1000;
const MISSING_VALUE = "–";

const errorTooltip = (hasValue: boolean) =>
  hasValue
    ? "Couldn't refresh, showing the last known value"
    : "Couldn't load, refresh to try again";

function todayTooltip(worktime: ReturnType<typeof useTodayWorktime>) {
  if (worktime.hasEntriesError && !worktime.timeEntries)
    return errorTooltip(false);
  if (worktime.isTimerMissing)
    return "Couldn't load the timer, the total may be too low";
  if (worktime.hasEntriesError || worktime.hasTimerError)
    return errorTooltip(true);
  return worktime.timerStart ? "Timer running" : undefined;
}

export default function TodayWidget() {
  const worktime = useTodayWorktime();
  const isTimerRunning = worktime.timerStart !== undefined;
  const nowMs = useNow(ONE_MINUTE_MS, isTimerRunning);

  const totalSeconds =
    worktime.entriesSeconds + elapsedSeconds(worktime.timerStart, nowMs);
  const timerLabel = worktime.activeTimer
    ? `${worktime.activeTimer.task?.name ?? "Timer"} since ${worktime.activeTimer.start_time}`
    : "Today";

  const { overview, timeEntries, hasOverviewError, hasEntriesError } = worktime;
  const showToday = timeEntries || (hasEntriesError && overview);
  const showOverview = overview || (hasOverviewError && timeEntries);
  const overviewErrorTooltip = errorTooltip(overview !== undefined);

  return (
    <Widget.Stats
      isLoading={worktime.isLoading}
      actions={
        <WorktimeActions
          client={worktime.client}
          isTimerRunning={isTimerRunning}
          refresh={worktime.refresh}
        />
      }
    >
      <Widget.EmptyState
        title="Couldn't load Hakuna"
        subtitle="Refresh to try again"
      />
      {showToday && (
        <Widget.Stats.Item
          id="today"
          title={timerLabel}
          value={
            timeEntries
              ? formatDuration(totalSeconds, worktime.durationFormat)
              : MISSING_VALUE
          }
          fraction={isTimerRunning ? 1 : undefined}
          color={Color.Blue}
          isStale={hasEntriesError || worktime.hasTimerError}
          tooltip={todayTooltip(worktime)}
        />
      )}
      {showOverview && (
        <Widget.Stats.Item
          id="overtime"
          title="Overtime"
          value={
            overview
              ? formatOvertime(
                  overview.overtime_in_seconds,
                  worktime.durationFormat,
                )
              : MISSING_VALUE
          }
          isStale={hasOverviewError}
          tooltip={hasOverviewError ? overviewErrorTooltip : undefined}
        />
      )}
      {showOverview && (
        <Widget.Stats.Item
          id="vacation"
          title="Vacation left"
          value={
            overview ? `${overview.vacation.remaining_days} d` : MISSING_VALUE
          }
          isStale={hasOverviewError}
          tooltip={
            hasOverviewError
              ? overviewErrorTooltip
              : `${overview?.vacation.redeemed_days} days taken`
          }
        />
      )}
    </Widget.Stats>
  );
}
