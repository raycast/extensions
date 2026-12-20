import { Color, Icon, MenuBarExtra, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { formatRemaining } from "./lib/duration";
import { nudgeSchedulerIfOverdue, openCommand, refreshInBackground } from "./lib/refresh";
import {
  getSnapshot,
  isPaused,
  pauseAll,
  resetAllTimeouts,
  resumeAll,
  startBreakNow,
  stopActiveBreak,
} from "./lib/scheduler";
import { describePause, getNextBreak, getTimeoutStatus, PAUSE_OPTIONS } from "./lib/status";

async function act(hud: string, action: () => Promise<unknown>) {
  try {
    await action();
    await showHUD(hud);
    await refreshInBackground();
  } catch (error) {
    await showFailureToast(error, { title: "Timeout action failed" });
  }
}

export default function MenuBar() {
  const { data, error, isLoading } = usePromise(getSnapshot);
  useEffect(() => nudgeSchedulerIfOverdue(data), [data]);
  const now = Date.now();
  const timeouts = data?.timeouts ?? [];
  const state = data?.state ?? { timeouts: {} };
  const paused = isPaused(state, now);
  const next = getNextBreak(timeouts, state, now);
  // Only a break whose screen is already showing; a queued one counts down like any other.
  const activeTimeout =
    state.activeBreak && state.activeBreak.startsAt <= now
      ? timeouts.find((t) => t.id === state.activeBreak?.timeoutId)
      : undefined;

  let title: string | undefined;
  let icon = Icon.Clock;
  if (activeTimeout) {
    icon = Icon.Mug;
  } else if (paused) {
    icon = Icon.Pause;
  } else if (next) {
    // The menu bar refreshes about once a minute, so a seconds countdown would be stale.
    title = next.secondsLeft < 60 ? "<1m" : formatRemaining(next.secondsLeft);
  }

  return (
    <MenuBarExtra
      icon={icon}
      title={title}
      isLoading={isLoading}
      tooltip={next ? `${next.timeout.name} in ${formatRemaining(next.secondsLeft)}` : "Timeout"}
    >
      {activeTimeout && (
        <MenuBarExtra.Section title="On Break">
          <MenuBarExtra.Item
            title={`End ${activeTimeout.name} Now`}
            icon={Icon.Stop}
            onAction={() => act("Break ended", stopActiveBreak)}
          />
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title={describePause(state, now) ?? "Next Breaks"}>
        {error && <MenuBarExtra.Item title="Could not load timeouts" subtitle={String(error)} icon={Icon.Warning} />}
        {!error && timeouts.length === 0 && (
          <MenuBarExtra.Item
            title="Create a Timeout…"
            icon={Icon.Plus}
            onAction={() => openCommand("create-timeout")}
          />
        )}
        {timeouts.map((timeout) => {
          const status = getTimeoutStatus(timeout, state, now);
          return (
            <MenuBarExtra.Item
              key={timeout.id}
              title={timeout.name}
              subtitle={status.text}
              icon={status.icon}
              tooltip="Click to take this break now"
              onAction={() => act(`${timeout.name} started`, () => startBreakNow(timeout.id))}
            />
          );
        })}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        {paused ? (
          <MenuBarExtra.Item
            title="Resume Timeouts"
            icon={{ source: Icon.Play, tintColor: Color.Green }}
            onAction={() => act("Timeouts resumed", resumeAll)}
          />
        ) : (
          <MenuBarExtra.Submenu title="Pause Timeouts…" icon={Icon.Pause}>
            {PAUSE_OPTIONS.map((option) => (
              <MenuBarExtra.Item
                key={option.title}
                title={option.title}
                onAction={() => act(`Timeouts paused (${option.title.toLowerCase()})`, () => pauseAll(option.minutes))}
              />
            ))}
          </MenuBarExtra.Submenu>
        )}
        <MenuBarExtra.Item
          title="Restart All Countdowns"
          icon={Icon.RotateClockwise}
          onAction={() => act("All countdowns restarted", resetAllTimeouts)}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Manage Timeouts…" icon={Icon.List} onAction={() => openCommand("manage-timeouts")} />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
