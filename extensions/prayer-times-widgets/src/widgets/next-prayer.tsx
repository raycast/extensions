import { Action, ActionPanel, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction, RetryAction } from "../lib/actions";
import { formatClockTime, formatNextPrayerSubtitle, getPrayerName } from "../lib/format";
import { ACCENT_COLOR } from "../lib/theme";
import { usePrayerSchedule } from "../lib/use-prayer-schedule";

export default function NextPrayerWidget() {
  const { state, retry } = usePrayerSchedule("transition");

  if (state.status === "no-location" || state.status === "invalid-coordinates") {
    const subtitle = state.status === "no-location" ? "Choose a city in preferences" : "Check latitude and longitude";
    return (
      <Widget.Timer
        title="Set your location"
        isLoading={false}
        actions={
          <ActionPanel>
            <OpenPreferencesAction />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Set your location" subtitle={subtitle} />
      </Widget.Timer>
    );
  }

  if (state.status === "error" || !state.snapshot.nextPrayer) {
    return (
      <Widget.Timer
        title="Couldn't calculate times"
        isLoading={false}
        actions={
          <ActionPanel>
            <RetryAction onRetry={retry} />
            <OpenPreferencesAction />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Couldn't calculate times" subtitle="Press ↵ to retry" />
      </Widget.Timer>
    );
  }

  const { nextPrayer } = state.snapshot;
  const prayerName = getPrayerName(nextPrayer.key, {
    date: nextPrayer.date,
    fridayJumah: state.settings.fridayJumah,
  });
  const subtitle = formatNextPrayerSubtitle(
    nextPrayer.time,
    nextPrayer.isTomorrow,
    state.location.displayName,
    state.settings,
  );
  const copyValue = `${prayerName}: ${formatClockTime(nextPrayer.time, state.settings)}`;

  return (
    <Widget.Timer
      title={prayerName}
      subtitle={subtitle}
      endsAt={nextPrayer.time}
      duration={nextPrayer.intervalDurationMs ?? undefined}
      color={ACCENT_COLOR}
      isLoading={false}
      actions={
        <ActionPanel>
          <OpenTodayCommandAction />
          <Action.CopyToClipboard title="Copy Time" content={copyValue} />
          <OpenPreferencesAction />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No upcoming prayer" subtitle="Press ↵ to open prayer times" />
    </Widget.Timer>
  );
}
