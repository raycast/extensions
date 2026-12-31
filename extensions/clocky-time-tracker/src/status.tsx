import { useState } from "react";
import { usePromise, showFailureToast } from "@raycast/utils";
import { MenuBarExtra, Icon, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { getBalance } from "./balance";
import { getReminders, saveReminders } from "./storage";
import { menuAction, loadStatus, menuTitle, trackingActions } from "./tracking";
import {
  formatDelta,
  formatTimeAt,
  getActiveSession,
  getDayTarget,
  getDaySummary,
  getEstimatedWorkEnd,
  getForgotClockInSuggestion,
  isSessionPaused,
  msToClock,
} from "./utils";

export default function Command() {
  const { data, error, isLoading, revalidate } = usePromise(loadStatus, [], {
    // Surface scheduled refresh failures in the menu without a toast every minute.
    onError: (reason) => console.error("Could not load Clocky status", reason),
  });
  const [updating, setUpdating] = useState(false);
  const loading = isLoading || updating;

  const run = async (action: () => Promise<void>) => {
    setUpdating(true);
    try {
      await action();
    } catch (reason) {
      await showFailureToast(reason, { title: "Could not update tracking" });
    } finally {
      setUpdating(false);
    }
    await revalidate();
  };

  if (!data || error)
    return (
      <MenuBarExtra isLoading={loading} icon={Icon.Clock} tooltip={error ? "Could not refresh Clocky" : "Clocky"}>
        <MenuBarExtra.Item
          title="Could not refresh Clocky. Retry"
          onAction={async () => {
            await revalidate();
          }}
        />
      </MenuBarExtra>
    );

  const { sessions, calendar, account, thresholds, state, status, window, now } = data;
  const { settings, message } = status;
  const active = getActiveSession(sessions);
  const paused = active && isSessionPaused(active);
  const nowIso = now.toISOString();
  const { net } = getDaySummary(sessions, now, nowIso).totals;
  const { targetMs, leave, holiday } = getDayTarget(now, calendar);
  const workEnd = active && !paused ? getEstimatedWorkEnd(now, net, targetMs) : null;
  const overtime = account && getBalance(sessions, calendar, account, now);
  const icon = active ? (paused ? Icon.Pause : Icon.Play) : Icon.Circle;
  const title = menuTitle(getPreferenceValues<Preferences>().menuBarDisplay, net, overtime?.balance);
  const gap = state.pendingGap;
  const showGap = gap && gap.suggestedEndIso !== state.dismissedGapKey;
  const awake = state.awakeSinceIso ?? nowIso;
  const showStart =
    !settings.enabled &&
    !leave &&
    net < targetMs &&
    state.dismissedAwakeKey !== awake &&
    getForgotClockInSuggestion(active, awake, nowIso, thresholds.forgotClockInMs)?.shouldFlag;

  const control = (action: Parameters<typeof menuAction>[0]) => run(() => menuAction(action, active?.id));

  return (
    <MenuBarExtra
      isLoading={loading}
      icon={icon}
      title={title}
      tooltip={paused ? "Clocky · Paused" : active ? "Clocky · Working" : "Clocky · Off"}
    >
      <MenuBarExtra.Item title={`Today: ${msToClock(net)} / ${msToClock(targetMs)}`} />
      {workEnd && <MenuBarExtra.Item title={`Estimated work end: ${formatTimeAt(workEnd)}`} />}
      {leave && <MenuBarExtra.Item title={holiday ?? leave} />}
      <MenuBarExtra.Item title={`Daily delta: ${formatDelta(net - targetMs)}`} />
      {overtime && <MenuBarExtra.Item title={`Overtime: ${formatDelta(overtime.balance)}`} />}
      <MenuBarExtra.Section title={settings.enabled ? `Automatic · ${message}` : "Manual tracking"}>
        {active ? (
          <>
            <MenuBarExtra.Item
              title={paused ? "Resume" : "Pause"}
              icon={paused ? Icon.Play : Icon.Pause}
              onAction={() => control("pause")}
            />
            <MenuBarExtra.Item title="Clock Out" icon={Icon.Stop} onAction={() => control("finish")} />
          </>
        ) : (
          <MenuBarExtra.Item
            title={showStart ? "Forgot to clock in? Start now" : "Clock In Manually"}
            icon={Icon.Play}
            onAction={() => control("start")}
          />
        )}
        {showStart && (
          <MenuBarExtra.Item
            title="Ignore Reminder"
            onAction={() => run(async () => saveReminders({ ...(await getReminders()), dismissedAwakeKey: awake }))}
          />
        )}
        {showGap && (
          <>
            <MenuBarExtra.Item
              title={`Clock out before ${msToClock(gap.gapMs)} away`}
              onAction={() => control("gap")}
            />
            <MenuBarExtra.Item
              title="Ignore Reminder"
              onAction={() =>
                run(async () => saveReminders({ ...(await getReminders()), dismissedGapKey: gap.suggestedEndIso }))
              }
            />
          </>
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section title={`Mac activity · ${window} · 10 min idle`}>
        {trackingActions(status, active).map((action) => (
          <MenuBarExtra.Item key={action.title} title={action.title} onAction={() => run(action.run)} />
        ))}
        <MenuBarExtra.Item title="Tracking Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
