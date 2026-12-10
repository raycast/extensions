import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { asDroppyError, tool } from "../lib/droppy";
import { describeError, showDroppyFailure } from "../lib/feedback";
import { formatClock, parseDate } from "../lib/format";
import { DroppyBlue, Muted } from "../lib/theme";

/** The parts of `timers_status` this card shows (TimersMCPCapability.statusJSON). */
type Pomodoro = {
  available: boolean;
  active: boolean;
  run_mode?: "countdown" | "stopwatch";
  kind?: "focus" | "break";
  paused?: boolean;
  elapsed_seconds?: number;
  section?: string;
  duration_seconds?: number;
  overtime?: boolean;
  overtime_seconds?: number;
  remaining_seconds?: number;
};

type AppleClockTimer = { remaining_seconds: number; title?: string; ends_at?: string };

type TimersStatus = { pomodoro: Pomodoro; apple_clock_timer?: AppleClockTimer | null };

type Card = {
  title: string;
  subtitle?: string;
  endsAt?: number;
  startedAt?: number;
  duration?: number;
  pausedAt?: number;
  paused: boolean;
  /** Droppy's own session, which this card can pause and resume. */
  controllable: boolean;
};

const POLL_MS = 15_000;

function kindTitle(pomodoro: Pomodoro): string {
  if (pomodoro.run_mode === "stopwatch") return "Stopwatch";
  if (pomodoro.section && /timer/i.test(pomodoro.section)) return "Timer";
  return pomodoro.kind === "break" ? "Break" : "Focus";
}

/** Maps a status read at `now` onto Widget.Timer's endsAt / startedAt / pausedAt. */
function cardFor(status: TimersStatus, now: number): Card | undefined {
  const pomodoro = status.pomodoro;
  if (pomodoro?.available && pomodoro.active) {
    const title = kindTitle(pomodoro);
    const paused = pomodoro.paused === true;
    const pausedAt = paused ? now : undefined;
    if (pomodoro.run_mode === "stopwatch") {
      return {
        title,
        subtitle: paused ? "Paused" : "Pomodoro",
        startedAt: now - (pomodoro.elapsed_seconds ?? 0) * 1000,
        pausedAt,
        paused,
        controllable: true,
      };
    }
    const section = pomodoro.section && pomodoro.section !== title ? pomodoro.section : undefined;
    if (pomodoro.overtime) {
      return {
        title,
        subtitle: "Time's up",
        endsAt: now - (pomodoro.overtime_seconds ?? 0) * 1000,
        duration: pomodoro.duration_seconds ? pomodoro.duration_seconds * 1000 : undefined,
        paused: false,
        controllable: true,
      };
    }
    const endsAt = now + (pomodoro.remaining_seconds ?? 0) * 1000;
    return {
      title,
      subtitle: paused ? "Paused" : (section ?? `Ends ${formatClock(new Date(endsAt))}`),
      endsAt,
      duration: pomodoro.duration_seconds ? pomodoro.duration_seconds * 1000 : undefined,
      pausedAt,
      paused,
      controllable: true,
    };
  }
  const clock = status.apple_clock_timer;
  if (clock) {
    const endsAt = parseDate(clock.ends_at)?.getTime() ?? now + clock.remaining_seconds * 1000;
    return { title: clock.title || "Timer", subtitle: "Clock app", endsAt, paused: false, controllable: false };
  }
  return undefined;
}

export default function FocusTimerWidget() {
  const [card, setCard] = useState<Card>();
  const [problem, setProblem] = useState<{ title: string; subtitle: string }>();
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const status = await tool<TimersStatus>("timers_status");
      setCard(cardFor(status, Date.now()));
      setProblem(undefined);
    } catch (error) {
      const droppyError = asDroppyError(error);
      const description = describeError(droppyError);
      setCard(undefined);
      setProblem({
        title: description.title,
        subtitle: droppyError.kind === "failed" ? droppyError.message : description.message,
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const run =
    (name: string, args: Record<string, unknown> = {}) =>
    async () => {
      try {
        await tool(name, args);
      } catch (error) {
        await showDroppyFailure(error);
      }
      await load();
    };

  const openTimers = (
    <Action
      title="Open Timers"
      icon={Icon.Clock}
      onAction={() => launchCommand({ name: "timers", type: LaunchType.UserInitiated })}
    />
  );

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={card?.title ?? "Droppy Timer"}
      subtitle={card?.subtitle}
      endsAt={card?.endsAt}
      startedAt={card?.startedAt}
      duration={card?.duration}
      pausedAt={card?.pausedAt}
      color={card?.paused ? Muted : DroppyBlue}
      actions={
        <ActionPanel>
          {card?.controllable ? (
            <>
              {card.paused ? (
                <Action title="Resume" icon={Icon.Play} onAction={run("timer_resume")} />
              ) : (
                <Action title="Pause" icon={Icon.Pause} onAction={run("timer_pause")} />
              )}
              <Action title="Stop" icon={Icon.Stop} onAction={run("timer_stop")} />
            </>
          ) : card ? null : (
            <>
              <Action title="Start Focus" icon={Icon.BullsEye} onAction={run("pomodoro_start", { phase: "focus" })} />
              <Action
                title="Start 25-Minute Timer"
                icon={Icon.Hourglass}
                onAction={run("timer_start", { minutes: 25 })}
              />
            </>
          )}
          {openTimers}
        </ActionPanel>
      }
    >
      {problem ? (
        <Widget.EmptyState title={problem.title} subtitle={problem.subtitle} />
      ) : (
        <Widget.EmptyState title="No timer running" subtitle="Start one from Droppy's notch or here" />
      )}
    </Widget.Timer>
  );
}
