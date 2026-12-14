import { Color, Widget } from "@raycast/api";
import { WidgetActions } from "../components/WidgetActions";
import { formatDuration } from "../lib/duration";
import { isPaused, PAUSED_INDEFINITELY } from "../lib/scheduler";
import { describePause, getNextBreak } from "../lib/status";
import { useSnapshot } from "../lib/useSnapshot";

/** Countdown to the next break, or to the end of the running break. Raycast ticks the timer every second. */
export default function NextBreakWidget() {
  const { snapshot, now, reload, isLoading } = useSnapshot(15_000);

  if (!snapshot) {
    return <Widget.Timer isLoading={isLoading} title="Next Break" />;
  }

  const { timeouts, state } = snapshot;
  const next = getNextBreak(timeouts, state, now);
  const actions = <WidgetActions snapshot={snapshot} now={now} reload={reload} timeout={next?.timeout} />;

  const active = state.activeBreak;
  const activeTimeout = active && timeouts.find((t) => t.id === active.timeoutId);
  if (active && activeTimeout && active.startsAt <= now) {
    return (
      <Widget.Timer
        isLoading={false}
        title={activeTimeout.name}
        subtitle="On break"
        endsAt={active.endsAt}
        duration={activeTimeout.breakSeconds * 1000}
        color={Color.Orange}
        actions={actions}
      />
    );
  }

  if (isPaused(state, now)) {
    const indefinitely = state.pausedUntil === PAUSED_INDEFINITELY;
    return (
      <Widget.Timer
        isLoading={false}
        title="Paused"
        subtitle="Breaks resume in"
        endsAt={indefinitely ? undefined : state.pausedUntil}
        color={Color.Yellow}
        actions={actions}
      >
        <Widget.EmptyState title={describePause(state, now) ?? "Paused"} subtitle="Resume from the actions" />
      </Widget.Timer>
    );
  }

  if (!next) {
    const hasTimeouts = timeouts.some((t) => t.enabled);
    return (
      <Widget.Timer isLoading={false} title="Next Break" actions={actions}>
        <Widget.EmptyState
          title={hasTimeouts ? "No break scheduled" : "No timeouts"}
          subtitle={hasTimeouts ? "Outside of active hours" : "Create one to get regular breaks"}
        />
      </Widget.Timer>
    );
  }

  const runtime = state.timeouts[next.timeout.id];
  const cycleSeconds = runtime.snoozeCount > 0 ? next.timeout.snoozeSeconds : next.timeout.intervalSeconds;
  return (
    <Widget.Timer
      isLoading={false}
      title={next.timeout.name}
      subtitle={`${formatDuration(next.timeout.breakSeconds)} break${runtime.snoozeCount > 0 ? " · snoozed" : ""}`}
      endsAt={runtime.nextBreakAt}
      duration={cycleSeconds * 1000}
      actions={actions}
    />
  );
}
