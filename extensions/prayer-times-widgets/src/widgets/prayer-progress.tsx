import { ActionPanel, Color, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction, RetryAction } from "../lib/actions";
import { formatClockTime, formatElapsedDuration, formatRelativeDuration, getPrayerName } from "../lib/format";
import { ACCENT_COLOR, getGaugePrayerIcon } from "../lib/theme";
import { usePrayerSchedule } from "../lib/use-prayer-schedule";

export default function PrayerProgressWidget() {
  const { state, retry } = usePrayerSchedule("minute");

  if (state.status === "no-location" || state.status === "invalid-coordinates") {
    const subtitle = state.status === "no-location" ? "Choose a city in preferences" : "Check latitude and longitude";
    return (
      <Widget.Gauges
        variant="ring"
        isLoading={false}
        actions={
          <ActionPanel>
            <OpenPreferencesAction />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Set your location" subtitle={subtitle} />
      </Widget.Gauges>
    );
  }

  if (state.status === "error" || !state.snapshot.nextPrayer) {
    return (
      <Widget.Gauges
        variant="ring"
        isLoading={false}
        actions={
          <ActionPanel>
            <RetryAction onRetry={retry} />
            <OpenPreferencesAction />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Couldn't calculate times" subtitle="Press ↵ to retry" />
      </Widget.Gauges>
    );
  }

  const { nextPrayer } = state.snapshot;
  const nextPrayerName = getPrayerName(nextPrayer.key, {
    date: nextPrayer.date,
    fridayJumah: state.settings.fridayJumah,
  });
  const untilNextLabel = `Until ${nextPrayerName}`;
  const nextValue = formatRelativeDuration(nextPrayer.remainingMs, "gauge");
  const nextClock = formatClockTime(nextPrayer.time, state.settings);
  const pct = `${Math.round(nextPrayer.fraction * 100)}%`;

  const hasPrevious =
    nextPrayer.previousPrayerKey !== null && nextPrayer.previousPrayerTime !== null && nextPrayer.elapsedMs !== null;

  const previousPrayerName = hasPrevious
    ? getPrayerName(nextPrayer.previousPrayerKey!, {
        date: nextPrayer.previousPrayerDate ?? undefined,
        fridayJumah: state.settings.fridayJumah,
      })
    : null;
  const sincePreviousLabel = previousPrayerName ? `Since ${previousPrayerName}` : null;
  const elapsedValue = hasPrevious ? formatElapsedDuration(nextPrayer.elapsedMs!) : null;
  const previousClock = hasPrevious ? formatClockTime(nextPrayer.previousPrayerTime!, state.settings) : null;

  return (
    <Widget.Gauges
      variant="ring"
      isLoading={false}
      actions={
        <ActionPanel>
          <OpenTodayCommandAction />
          <OpenPreferencesAction />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No prayer progress" subtitle="Choose a city in preferences" />
      {hasPrevious && sincePreviousLabel && elapsedValue && (
        <Widget.Gauges.Item
          id="since-previous"
          title={sincePreviousLabel}
          subtitle={sincePreviousLabel}
          value={elapsedValue}
          fraction={nextPrayer.fraction}
          color={Color.PrimaryText}
          icon={getGaugePrayerIcon(nextPrayer.previousPrayerKey!)}
          tooltip={`${previousPrayerName} · ${previousClock} (${pct}) · ${untilNextLabel}: ${nextValue}`}
        />
      )}
      <Widget.Gauges.Item
        id="next-prayer"
        title={untilNextLabel}
        subtitle={untilNextLabel}
        value={nextValue}
        fraction={nextPrayer.fraction}
        color={ACCENT_COLOR}
        icon={getGaugePrayerIcon(nextPrayer.key)}
        tooltip={`${nextPrayerName} · ${nextClock} (${pct})`}
      />
    </Widget.Gauges>
  );
}
