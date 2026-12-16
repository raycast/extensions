import { Color, Widget } from "@raycast/api";
import { formatDuration, formatOvertime } from "../duration";
import { useNow } from "../use-now";
import { elapsedSeconds, useTodayWorktime } from "../worktime";
import { WorktimeActions } from "./worktime-actions";

const ONE_MINUTE_MS = 60 * 1000;

export default function TodayWidget() {
  const worktime = useTodayWorktime();
  const isTimerRunning = worktime.timerStart !== undefined;
  const nowMs = useNow(ONE_MINUTE_MS, isTimerRunning);

  const totalSeconds =
    worktime.entriesSeconds + elapsedSeconds(worktime.timerStart, nowMs);
  const timerLabel = worktime.activeTimer
    ? `${worktime.activeTimer.task?.name ?? "Timer"} since ${worktime.activeTimer.start_time}`
    : "Today";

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
      {worktime.timeEntries && (
        <Widget.Stats.Item
          id="today"
          title={timerLabel}
          value={formatDuration(totalSeconds, worktime.durationFormat)}
          fraction={isTimerRunning ? 1 : undefined}
          color={Color.Blue}
          isStale={worktime.isStale}
          tooltip={isTimerRunning ? "Timer running" : undefined}
        />
      )}
      {worktime.overview && (
        <Widget.Stats.Item
          id="overtime"
          title="Overtime"
          value={formatOvertime(
            worktime.overview.overtime_in_seconds,
            worktime.durationFormat,
          )}
        />
      )}
      {worktime.overview && (
        <Widget.Stats.Item
          id="vacation"
          title="Vacation left"
          value={`${worktime.overview.vacation.remaining_days} d`}
          tooltip={`${worktime.overview.vacation.redeemed_days} days taken`}
        />
      )}
    </Widget.Stats>
  );
}
