import {
  Alert,
  Color,
  confirmAlert,
  Icon,
  LaunchProps,
  LaunchType,
  MenuBarExtra,
  environment,
  getPreferenceValues,
  launchCommand,
  Toast,
} from "@raycast/api";
import { useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import {
  formatDuration,
  startCaffeinate,
  stopCaffeinate,
  deviceName,
  prepareUserStop,
  showFailure,
  getCaffeinationState,
  stopLegacyCaffeinate,
  CaffeinationState,
  DURATION_PRESETS,
  EMPTY_STATE,
} from "./utils";
import { checkBatteryLimit, checkPowerConnected, maybeAutoCaffeinate } from "./status";
import { getBatteryBlock } from "./battery";
import { useMenuVisibility } from "./hooks/useMenuVisibility";
import { getSleepOptions, setSleepOption, SleepOption } from "./sleepOptions";

const menuSleepOptions = (
  [
    { key: "preventDisplay", title: "Prevent Display Sleep" },
    { key: "allowScreenSaver", title: "Allow Screen Saver", macOnly: true },
    { key: "allowDisplaySleepWhenLocked", title: "Allow Display Sleep When Locked", macOnly: true },
    { key: "preventSystem", title: "Prevent System Sleep" },
    { key: "preventDisk", title: "Prevent Disk Sleep", macOnly: true },
  ] satisfies { key: SleepOption; title: string; macOnly?: boolean }[]
).filter((option) => !option.macOnly || process.platform !== "win32");

// Apply the Battery Limit first, so the menu doesn't show a session it is about to end. The automatic starts run
// here too, because Raycast can unload a background menu bar command as soon as it stops loading.
async function loadMenuState(): Promise<CaffeinationState> {
  await checkBatteryLimit({ menubar: false, status: true }).catch((error) =>
    console.error("Cannot apply the Battery Limit:", error),
  );
  await maybeAutoCaffeinate().catch((error) => console.error("Cannot start caffeination on launch:", error));
  await checkPowerConnected().catch((error) => console.error("Cannot start caffeination on power:", error));
  return getCaffeinationState();
}

function useCaffeinateInfo() {
  // Raycast relaunches the menu bar command on every click; the cached result
  // keeps the menu populated while the fresh process scan runs.
  const result = useCachedPromise(loadMenuState, [], { onError: () => {} });
  const { revalidate } = result;
  useEffect(() => {
    const interval = setInterval(() => revalidate(), process.platform === "win32" ? 5000 : 60000);
    return () => clearInterval(interval);
  }, [revalidate]);
  return result;
}

// A stop whose follow-up read failed reports no count, but the processes it didn't stop still run.
function withUntouched(stopped: CaffeinationState, untouched: number | null): CaffeinationState {
  if (stopped.externalCount !== null || untouched === null) return stopped;
  return { ...stopped, externalCount: untouched, isRunning: stopped.isManaged || untouched > 0 };
}

export default function Command(props: LaunchProps) {
  const [cachedCaffeinated, setCachedCaffeinated] = useCachedState<boolean>("caffeinateStatus");
  const { isLoading, data: state, mutate, error } = useCaffeinateInfo();
  const sleepOptions = usePromise(getSleepOptions, [], { onError: (error) => console.error(error) });
  const data = state ?? EMPTY_STATE;
  // While loading, `state` may be the snapshot saved by an earlier launch. Rows can
  // show it, but the icon and caffeinateStatus follow only this launch's own scan,
  // falling back to the flag the start/stop handlers keep current.
  const isFresh = Boolean(state) && !isLoading && !error;
  const displayCaffeinateStatus = isFresh ? state?.isRunning : (cachedCaffeinated ?? state?.isRunning);
  const preferences = getPreferenceValues<Preferences.Index>();
  const isHideEnabled = Boolean(preferences.hidenWhenDecaffeinated);

  const [, setTick] = useState(0);

  useEffect(() => {
    if (isFresh && state) setCachedCaffeinated(state.isRunning);
  }, [isFresh, state, setCachedCaffeinated]);

  const isUserInitiated = props.launchType === LaunchType.UserInitiated;
  const { isVisible, keepVisibleAfterStop } = useMenuVisibility({
    isRunning: displayCaffeinateStatus,
    isUserInitiated,
    initialUserInitiated: isUserInitiated || environment.launchType === LaunchType.UserInitiated,
    hideWhenInactive: isHideEnabled,
    isLoading,
    hasError: Boolean(error),
  });

  useEffect(() => {
    if (!data.isManaged || data.totalSeconds === null || data.startTime === null) return;
    const interval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(interval);
  }, [data.isManaged, data.totalSeconds, data.startTime]);

  const liveRemaining = (() => {
    if (!data.isManaged || data.totalSeconds === null || data.startTime === null) return null;
    const remain = data.totalSeconds - Math.floor((Date.now() - data.startTime) / 1000);
    return remain > 0 ? `${formatDuration(remain)} remain` : null;
  })();

  const indefinitelyActive = data.isManaged && data.totalSeconds === null;

  const untilActive =
    data.isManaged &&
    data.totalSeconds !== null &&
    data.startTime !== null &&
    !DURATION_PRESETS.some((p) => p.seconds === data.totalSeconds);

  const untilSubtitle = (() => {
    if (!untilActive || data.totalSeconds === null || data.startTime === null) return undefined;
    const target = new Date(data.startTime + data.totalSeconds * 1000);
    const time = target.toLocaleTimeString([], { timeStyle: "short" });
    const sameDay = target.toDateString() === new Date().toDateString();
    const targetLabel = sameDay ? time : `${target.toLocaleDateString([], { weekday: "short" })} ${time}`;
    return liveRemaining ? `${targetLabel} — ${liveRemaining}` : targetLabel;
  })();

  const handleStartFor = async (seconds: number | null, durationLabel: string) => {
    // Below the Battery Limit the start is refused, so the icon must not show it running.
    const refused = (await getBatteryBlock()) !== undefined;
    if (!refused) setCachedCaffeinated(true);
    const additionalArgs = seconds === null ? undefined : `-t ${seconds}`;
    const reason =
      seconds === null
        ? undefined
        : { kind: "for" as const, endsAt: new Date(Date.now() + seconds * 1000).toISOString() };
    const hudMessage =
      seconds === null
        ? `Caffeinating your ${deviceName()} ${durationLabel}`
        : `Caffeinating your ${deviceName()} for ${durationLabel}`;
    try {
      const start = startCaffeinate({ menubar: true, status: true }, hudMessage, additionalArgs, reason);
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
      // The refused start may have ended a running session, or the limit applied only after the check above.
      if ((await start).batteryRefusal) setCachedCaffeinated(Boolean(data.externalCount));
    } catch (error) {
      setCachedCaffeinated(data.isRunning);
      await showFailure({ style: Toast.Style.Failure, title: "Failed to caffeinate", message: String(error) });
    }
  };

  const handleStopLegacy = async () => {
    const legacy = data.legacySession;
    if (!legacy) return;
    try {
      // With no Coffee-managed session, this process may be what keeps a running
      // schedule satisfied; stopping it is then a decaffeination like any other.
      // With a managed session running, it is only a leftover and the schedule is untouched.
      const decision = data.isManaged ? { allowed: true, pauseRunningSchedule: false } : await prepareUserStop();
      if (!decision.allowed) return;
      const confirmed = await confirmAlert({
        title: "Stop this caffeinate process?",
        message:
          `Process ${legacy.pid} was already running when this version of Coffee first started, and it was ` +
          "launched the way earlier versions of Coffee launched caffeinate. Coffee cannot confirm it started " +
          "this process: a terminal or another app could have launched it the same way.",
        primaryAction: { title: "Stop Process", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;
      // The previous session was one of the counted processes.
      const untouched = data.externalCount === null ? null : data.externalCount - 1;
      const operation = stopLegacyCaffeinate({ menubar: true, status: true }, legacy, {
        pauseRunningSchedule: decision.pauseRunningSchedule,
      }).then((stopped) => withUntouched(stopped, untouched));
      await mutate(operation);
      const stopped = await operation;
      setCachedCaffeinated(stopped.isRunning);
      if (isHideEnabled && !stopped.isRunning) keepVisibleAfterStop();
    } catch (error) {
      await showFailure({
        style: Toast.Style.Failure,
        title: "Failed to stop caffeinate process",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const legacySubtitle = (() => {
    if (!data.legacySession) return undefined;
    if (data.legacySession.endsAt === null) return "Started before update";
    const remain = Math.floor((data.legacySession.endsAt - Date.now()) / 1000);
    return remain > 0 ? `Started before update — ${formatDuration(remain)} remain` : "Started before update";
  })();
  const externalCount = (data.externalCount ?? 0) - (data.legacySession ? 1 : 0);
  const externalSummary = `${externalCount} ${externalCount === 1 ? "process" : "processes"}`;

  const handleDeactivate = async () => {
    try {
      const decision = await prepareUserStop();
      if (!decision.allowed) return;
      const operation = stopCaffeinate({ menubar: true, status: true }, isHideEnabled, {
        pauseRunningSchedule: decision.pauseRunningSchedule,
      }).then((stopped) => withUntouched(stopped, data.externalCount));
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
      const stopped = await operation;
      setCachedCaffeinated(stopped.isRunning);
      if (isHideEnabled && !stopped.isRunning) keepVisibleAfterStop();
    } catch {
      setCachedCaffeinated(data.isRunning);
      await showFailure({
        style: Toast.Style.Failure,
        title: "Failed to decaffeinate",
        message: "Caffeination may still be running",
      });
      return;
    }
  };

  const handleShowBlockers = async () => {
    try {
      await launchCommand({ name: "showSleepBlockers", type: LaunchType.UserInitiated });
    } catch (error) {
      await showFailure({
        style: Toast.Style.Failure,
        title: "Failed to open Show Sleep Blockers",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const changeSleepOption = async (key: SleepOption, enabled: boolean) => {
    try {
      await setSleepOption(key, enabled);
      await sleepOptions.revalidate();
    } catch (error) {
      await showFailure({ style: Toast.Style.Failure, title: "Couldn't change sleep option", message: String(error) });
    }
  };

  if (!isVisible) {
    return null;
  }

  return (
    <MenuBarExtra
      // Keep Raycast from unloading the command before its own scan has landed.
      isLoading={isLoading || sleepOptions.isLoading}
      icon={
        displayCaffeinateStatus
          ? { source: `${preferences.icon}-filled.svg`, tintColor: Color.PrimaryText }
          : { source: `${preferences.icon}-empty.svg`, tintColor: Color.PrimaryText }
      }
    >
      {error ? (
        <MenuBarExtra.Item title="Caffeination status unavailable" />
      ) : isLoading && !state ? null : (
        <>
          {/* The menu renders cached state, then the fresh scan while it may be open.
              Raycast leaves blank rows when an open menu inserts or removes rows, so
              these rows always exist and only their text and action change. */}
          {data.externalCount !== null &&
            (data.legacySession ? (
              <MenuBarExtra.Item
                title="Stop Likely Coffee Session…"
                subtitle={externalCount > 0 ? `${legacySubtitle} · ${externalCount} external` : legacySubtitle}
                onAction={handleStopLegacy}
              />
            ) : (
              // Keep a subtitle: Raycast blanks an open row whose subtitle is removed.
              <MenuBarExtra.Item
                title="External caffeination"
                subtitle={externalCount > 0 ? externalSummary : "None"}
                onAction={handleShowBlockers}
              />
            ))}
          <MenuBarExtra.Submenu
            title={sleepOptions.error ? "Sleep Options Unavailable" : "Options for Future Sessions"}
          >
            {menuSleepOptions.map(({ key, title }) => {
              const options = sleepOptions.error ? undefined : sleepOptions.data;
              if (!options) return <MenuBarExtra.Item key={key} title={title} />;
              const needsDisplay =
                (key === "allowScreenSaver" || key === "allowDisplaySleepWhenLocked") && !options.preventDisplay;
              const enabled = !needsDisplay && options[key];
              return (
                <MenuBarExtra.Item
                  key={key}
                  title={title}
                  icon={enabled ? "switch-on.svg" : "switch-off.svg"}
                  tooltip={needsDisplay ? undefined : `Turn ${title} ${enabled ? "Off" : "On"}`}
                  subtitle={needsDisplay ? "Requires Prevent Display Sleep" : undefined}
                  onAction={needsDisplay ? undefined : () => changeSleepOption(key, !enabled)}
                />
              );
            })}
          </MenuBarExtra.Submenu>
          <MenuBarExtra.Section title="Caffeinate">
            <MenuBarExtra.Item
              title="Indefinitely"
              icon={indefinitelyActive ? Icon.Checkmark : undefined}
              onAction={indefinitelyActive ? handleDeactivate : () => handleStartFor(null, "indefinitely")}
            />
            {DURATION_PRESETS.map(({ label, seconds }) => {
              const isActive = data.isManaged && data.totalSeconds === seconds;
              return (
                <MenuBarExtra.Item
                  key={label}
                  title={label}
                  subtitle={isActive ? (liveRemaining ?? undefined) : undefined}
                  icon={isActive ? Icon.Checkmark : undefined}
                  onAction={isActive ? handleDeactivate : () => handleStartFor(seconds, label.toLowerCase())}
                />
              );
            })}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title="Until…"
              subtitle={untilSubtitle}
              icon={untilActive ? Icon.Checkmark : undefined}
              onAction={
                untilActive
                  ? handleDeactivate
                  : () => launchCommand({ name: "caffeinateUntil", type: LaunchType.UserInitiated })
              }
            />
            <MenuBarExtra.Item
              title="Stop Coffee Caffeination"
              onAction={data.isManaged ? handleDeactivate : undefined}
            />
          </MenuBarExtra.Section>
        </>
      )}
    </MenuBarExtra>
  );
}
