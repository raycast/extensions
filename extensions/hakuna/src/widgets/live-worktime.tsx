import { Color, Widget } from "@raycast/api";
import { useTodayWorktime } from "../worktime";
import { WorktimeActions } from "./worktime-actions";

export default function LiveWorktimeWidget() {
  const worktime = useTodayWorktime();
  const nowMs = Date.now();
  const entriesMs = worktime.entriesSeconds * 1000;

  const timerStartMs = worktime.timerStart?.getTime();
  const isTimerRunning = timerStartMs !== undefined && timerStartMs <= nowMs;
  const hasWorktime = isTimerRunning || worktime.entriesSeconds > 0;

  const startedAt = hasWorktime
    ? (isTimerRunning ? timerStartMs : nowMs) - entriesMs
    : undefined;
  const pausedAt = hasWorktime && !isTimerRunning ? nowMs : undefined;

  const timer = worktime.activeTimer;
  const noTimerLabel = worktime.isTimerMissing
    ? "Couldn't load the timer"
    : "No timer running";
  const subtitle = timer
    ? `${timer.task?.name ?? "Timer"} ${isTimerRunning ? "since" : "starts at"} ${timer.start_time}`
    : noTimerLabel;

  return (
    <Widget.Timer
      isLoading={worktime.isLoading}
      title="Today"
      subtitle={subtitle}
      startedAt={startedAt}
      pausedAt={pausedAt}
      color={isTimerRunning ? Color.Blue : undefined}
      actions={
        <WorktimeActions
          client={worktime.client}
          isTimerRunning={isTimerRunning}
          refresh={worktime.refresh}
        />
      }
    >
      {worktime.loadFailed ? (
        <Widget.EmptyState
          title="Couldn't load Hakuna"
          subtitle="Refresh to try again"
        />
      ) : (
        <Widget.EmptyState
          title="Nothing tracked today"
          subtitle="Start a timer"
        />
      )}
    </Widget.Timer>
  );
}
