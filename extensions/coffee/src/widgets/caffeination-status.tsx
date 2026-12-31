import { Action, ActionPanel, getPreferenceValues, Icon, launchCommand, LaunchType, Toast, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import {
  DURATION_PRESETS,
  EMPTY_STATE,
  getCaffeinationState,
  prepareUserStop,
  showFailure,
  startCaffeinate,
  stopCaffeinate,
} from "../utils";
import { describeWidgetStatus } from "../widgetStatus";
import { getBatteryBlock } from "../battery";

// Raycast's interval only refreshes a hidden card; a visible one has to poll for itself.
const VISIBLE_REFRESH_MS = 5000;

export default function CaffeinationStatus() {
  // Raycast starts the widget fresh for every refresh; the cached result shows until the new scan lands.
  const {
    isLoading,
    data: state,
    error,
    mutate,
    revalidate,
  } = useCachedPromise(getCaffeinationState, [], { onError: () => {} });
  const data = state ?? EMPTY_STATE;
  const { style } = getPreferenceValues<Preferences.Widgets.CaffeinationStatus>();

  useEffect(() => {
    const interval = setInterval(() => revalidate(), VISIBLE_REFRESH_MS);
    return () => clearInterval(interval);
  }, [revalidate]);

  // Starting and stopping show no HUD: a HUD closes the Raycast window, and the card already shows the result.
  const handleStart = async (seconds: number | null) => {
    // The card must not show a refused start as running.
    const refused = (await getBatteryBlock()) !== undefined;
    const reason =
      seconds === null
        ? undefined
        : { kind: "for" as const, endsAt: new Date(Date.now() + seconds * 1000).toISOString() };
    const additionalArgs = seconds === null ? undefined : `-t ${seconds}`;
    try {
      const start = startCaffeinate({ menubar: true, status: true }, undefined, additionalArgs, reason);
      await mutate(
        start,
        refused
          ? undefined
          : {
              optimisticUpdate: () => ({
                ...data,
                isRunning: true,
                isManaged: true,
                sessionId: null,
                totalSeconds: seconds,
                startTime: Date.now(),
                reason,
              }),
            },
      );
      const { batteryRefusal } = await start;
      // The card can't say why nothing started.
      if (batteryRefusal) await showFailure({ style: Toast.Style.Failure, title: batteryRefusal });
    } catch (error) {
      await showFailure({ style: Toast.Style.Failure, title: "Failed to caffeinate", message: String(error) });
    }
  };

  const handleStop = async () => {
    try {
      const decision = await prepareUserStop();
      if (!decision.allowed) return;
      const operation = stopCaffeinate({ menubar: true, status: true }, false, {
        pauseRunningSchedule: decision.pauseRunningSchedule,
      });
      await mutate(operation, {
        optimisticUpdate: () => ({
          ...data,
          isRunning: Boolean(data.externalCount),
          isManaged: false,
          sessionId: null,
          totalSeconds: null,
          startTime: null,
          reason: undefined,
        }),
      });
    } catch {
      await showFailure({
        style: Toast.Style.Failure,
        title: "Failed to decaffeinate",
        message: "Caffeination may still be running",
      });
    }
  };

  const status = describeWidgetStatus(state, Boolean(error));
  const actions = (
    <ActionPanel>
      {error ? (
        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
      ) : data.isManaged ? (
        <Action title="Decaffeinate" icon={Icon.Stop} onAction={handleStop} />
      ) : (
        <Action title="Caffeinate" icon={Icon.Play} onAction={() => handleStart(null)} />
      )}
      <ActionPanel.Submenu title="Caffeinate for" icon={Icon.Clock}>
        {DURATION_PRESETS.map(({ label, seconds }) => (
          <Action key={label} title={label} onAction={() => handleStart(seconds)} />
        ))}
      </ActionPanel.Submenu>
      <Action
        title="Caffeinate Until…"
        icon={Icon.Calendar}
        onAction={() => launchCommand({ name: "caffeinateUntil", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Schedule Caffeination"
        icon={Icon.Calendar}
        onAction={() => launchCommand({ name: "addSchedule", type: LaunchType.UserInitiated })}
      />
      {process.platform !== "win32" && (
        <Action
          title="Show Sleep Blockers"
          icon={Icon.MagnifyingGlass}
          onAction={() => launchCommand({ name: "showSleepBlockers", type: LaunchType.UserInitiated })}
        />
      )}
    </ActionPanel>
  );

  if (style === "timer") {
    return (
      <Widget.Timer
        isLoading={isLoading}
        title={status.title}
        subtitle={status.subtitle}
        endsAt={status.endsAt}
        startedAt={status.startedAt}
        duration={status.duration}
        actions={actions}
      >
        {/* Shown when nothing is being timed: decaffeinated, external only, or unavailable. */}
        <Widget.EmptyState title={status.title} subtitle={status.subtitle} />
      </Widget.Timer>
    );
  }

  return <Widget.Status isLoading={isLoading} title={status.title} subtitle={status.subtitle} actions={actions} />;
}
