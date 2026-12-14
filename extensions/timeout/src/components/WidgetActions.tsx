import { Action, ActionPanel, Icon, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { refreshInBackground } from "../lib/refresh";
import {
  isPaused,
  pauseAll,
  resetAllTimeouts,
  resumeAll,
  Snapshot,
  startBreakNow,
  stopActiveBreak,
} from "../lib/scheduler";
import { Timeout } from "../lib/types";

/** Runs an action from a widget, confirms it with a HUD and refreshes everything that shows the state. */
export async function runWidgetAction(hud: string, action: () => Promise<unknown>, reload: () => Promise<void>) {
  try {
    await action();
    await showHUD(hud);
  } catch (error) {
    await showHUD(`Timeout: ${String(error)}`);
  }
  await reload();
  await refreshInBackground();
}

export function openCommand(name: "manage-timeouts" | "create-timeout") {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

interface Props {
  snapshot: Snapshot;
  now: number;
  reload: () => Promise<void>;
  /** The timeout "Take Break Now" applies to. */
  timeout?: Timeout;
}

/** Actions shared by the widgets: break, pause / resume and opening the extension. */
export function WidgetActions({ snapshot, now, reload, timeout }: Props) {
  const { state, timeouts } = snapshot;
  const paused = isPaused(state, now);
  const run = (hud: string, action: () => Promise<unknown>) => runWidgetAction(hud, action, reload);

  return (
    <ActionPanel>
      {timeouts.length === 0 && (
        <Action title="Create Timeout" icon={Icon.Plus} onAction={() => openCommand("create-timeout")} />
      )}
      {state.activeBreak ? (
        <Action title="End Break Now" icon={Icon.Stop} onAction={() => run("Break ended", stopActiveBreak)} />
      ) : (
        timeout && (
          <Action
            title={`Take ${timeout.name} Now`}
            icon={Icon.Mug}
            onAction={() => run(`${timeout.name} started`, () => startBreakNow(timeout.id))}
          />
        )
      )}
      {paused ? (
        <Action title="Resume Timeouts" icon={Icon.Play} onAction={() => run("Timeouts resumed", resumeAll)} />
      ) : (
        <>
          <Action
            title="Pause for 30 Minutes"
            icon={Icon.Pause}
            onAction={() => run("Paused for 30m", () => pauseAll(30))}
          />
          <Action
            title="Pause for 1 Hour"
            icon={Icon.Pause}
            onAction={() => run("Paused for 1h", () => pauseAll(60))}
          />
          <Action
            title="Pause Until Resumed"
            icon={Icon.Pause}
            onAction={() => run("Paused until resumed", () => pauseAll())}
          />
        </>
      )}
      <Action
        title="Restart All Countdowns"
        icon={Icon.RotateClockwise}
        onAction={() => run("All countdowns restarted", resetAllTimeouts)}
      />
      <Action title="Manage Timeouts" icon={Icon.List} onAction={() => openCommand("manage-timeouts")} />
    </ActionPanel>
  );
}
