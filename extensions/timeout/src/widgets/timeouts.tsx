import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { WidgetActions } from "../components/WidgetActions";
import { formatRemaining } from "../lib/duration";
import { isPaused } from "../lib/scheduler";
import { describeSchedule, getTimeoutStatus } from "../lib/status";
import { RuntimeState, Timeout } from "../lib/types";
import { useSnapshot } from "../lib/useSnapshot";

/** How far the current work interval of a timeout has progressed, from 0 to 1. */
function progress(timeout: Timeout, state: RuntimeState, secondsLeft: number) {
  const runtime = state.timeouts[timeout.id];
  const cycleSeconds = runtime && runtime.snoozeCount > 0 ? timeout.snoozeSeconds : timeout.intervalSeconds;
  return Math.min(1, Math.max(0, 1 - secondsLeft / cycleSeconds));
}

/** One ring per timeout that fills up until its next break. */
export default function TimeoutsWidget() {
  const { snapshot, error, now, reload, isLoading } = useSnapshot(15_000);

  if (!snapshot) {
    return (
      <Widget.Gauges
        isLoading={isLoading}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.RotateClockwise} onAction={reload} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState
          title={error ? "Could not load timeouts" : "Loading…"}
          subtitle={error ? String(error) : undefined}
        />
      </Widget.Gauges>
    );
  }

  const { timeouts, state } = snapshot;
  const paused = isPaused(state, now);
  // Running timeouts first, soonest break first.
  const sorted = [...timeouts].sort((a, b) => {
    const left = (t: Timeout) => getTimeoutStatus(t, state, now).secondsLeft ?? Infinity;
    return left(a) - left(b);
  });

  return (
    <Widget.Gauges isLoading={isLoading} actions={<WidgetActions snapshot={snapshot} now={now} reload={reload} />}>
      {sorted.slice(0, 12).map((timeout) => {
        const status = getTimeoutStatus(timeout, state, now);
        const onBreak = state.activeBreak?.timeoutId === timeout.id;

        let value: string;
        let fraction: number | undefined;
        let color: Color.ColorLike | undefined;
        if (status.secondsLeft !== undefined) {
          value = formatRemaining(status.secondsLeft);
          fraction = progress(timeout, state, status.secondsLeft);
          color = status.secondsLeft < 120 ? Color.Orange : Color.Green;
        } else if (onBreak) {
          value = "Break";
          fraction = 1;
          color = Color.Orange;
        } else if (!timeout.enabled) {
          value = "Off";
        } else {
          value = paused ? "Paused" : "Idle";
          color = paused ? Color.Yellow : undefined;
        }

        return (
          <Widget.Gauges.Item
            key={timeout.id}
            id={timeout.id}
            title={timeout.name}
            subtitle={status.text}
            value={value}
            fraction={fraction}
            color={color}
            tooltip={describeSchedule(timeout)}
            actions={<WidgetActions snapshot={snapshot} now={now} reload={reload} timeout={timeout} />}
          />
        );
      })}
      <Widget.EmptyState title="No timeouts" subtitle="Create one to get regular breaks" />
    </Widget.Gauges>
  );
}
