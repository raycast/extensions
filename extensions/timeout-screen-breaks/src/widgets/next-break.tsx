import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { ReactNode } from "react";
import { WidgetActions } from "../components/WidgetActions";
import { formatDuration } from "../lib/duration";
import { isPaused, PAUSED_INDEFINITELY } from "../lib/scheduler";
import { describePause, getNextBreak } from "../lib/status";
import { useSnapshot } from "../lib/useSnapshot";

type TimerCardProps = Omit<Widget.Timer.Props, "children"> & {
  emptyTitle?: string;
  emptySubtitle?: string;
};

/** A timer card that always carries an empty state, shown whenever there is nothing to count down to. */
function TimerCard({ emptyTitle, emptySubtitle, ...props }: TimerCardProps) {
  return (
    <Widget.Timer {...props}>
      <Widget.EmptyState title={emptyTitle ?? "No break scheduled"} subtitle={emptySubtitle} />
    </Widget.Timer>
  );
}

/** Countdown to the next break, or to the end of the running break. Raycast ticks the timer every second. */
export default function NextBreakWidget() {
  const { snapshot, error, now, reload, isLoading } = useSnapshot(15_000);

  if (!snapshot) {
    return (
      <TimerCard
        isLoading={isLoading}
        title="Next Break"
        emptyTitle={error ? "Could not load timeouts" : "Loading…"}
        emptySubtitle={error ? String(error) : undefined}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.RotateClockwise} onAction={reload} />
          </ActionPanel>
        }
      />
    );
  }

  const { timeouts, state } = snapshot;
  const next = getNextBreak(timeouts, state, now);
  const actions: ReactNode = <WidgetActions snapshot={snapshot} now={now} reload={reload} timeout={next?.timeout} />;

  const active = state.activeBreak;
  const activeTimeout = active && timeouts.find((t) => t.id === active.timeoutId);
  if (active && activeTimeout && active.startsAt <= now) {
    return (
      <TimerCard
        isLoading={isLoading}
        title={activeTimeout.name}
        subtitle="On break"
        endsAt={active.endsAt}
        duration={activeTimeout.breakSeconds * 1000}
        color={Color.Orange}
        emptyTitle="Break finished"
        actions={actions}
      />
    );
  }

  if (isPaused(state, now)) {
    const indefinitely = state.pausedUntil === PAUSED_INDEFINITELY;
    return (
      <TimerCard
        isLoading={isLoading}
        title="Paused"
        subtitle="Breaks resume in"
        endsAt={indefinitely ? undefined : state.pausedUntil}
        color={Color.Yellow}
        emptyTitle={describePause(state, now) ?? "Paused"}
        emptySubtitle="Resume from the actions"
        actions={actions}
      />
    );
  }

  if (!next) {
    const hasTimeouts = timeouts.some((t) => t.enabled);
    return (
      <TimerCard
        isLoading={isLoading}
        title="Next Break"
        emptyTitle={hasTimeouts ? "No break scheduled" : "No timeouts"}
        emptySubtitle={hasTimeouts ? "Outside of active hours" : "Create one to get regular breaks"}
        actions={actions}
      />
    );
  }

  const runtime = state.timeouts[next.timeout.id];
  // A break screen that is already queued appears at its own start time.
  const queued = active?.timeoutId === next.timeout.id ? active : undefined;
  const cycleSeconds = runtime.snoozeCount > 0 ? next.timeout.snoozeSeconds : next.timeout.intervalSeconds;
  return (
    <TimerCard
      isLoading={isLoading}
      title={next.timeout.name}
      subtitle={`${formatDuration(next.timeout.breakSeconds)} break${runtime.snoozeCount > 0 ? " · snoozed" : ""}`}
      endsAt={queued?.startsAt ?? runtime.nextBreakAt}
      duration={cycleSeconds * 1000}
      emptyTitle="Break is starting"
      actions={actions}
    />
  );
}
