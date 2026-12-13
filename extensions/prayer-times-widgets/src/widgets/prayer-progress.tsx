import { ActionPanel, Color, type Image, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction, RetryAction } from "../lib/actions";
import { formatClockTime, formatElapsedDuration, formatRelativeDuration } from "../lib/format";
import { getPrayerName, getSinceLabel, getStrings, getUntilLabel } from "../lib/i18n";
import { joinDisplayParts, orderProgressGauges, rtlDisplay } from "../lib/rtl";
import { ACCENT_COLOR, getGaugePrayerIcon } from "../lib/theme";
import { usePrayerSchedule } from "../lib/use-prayer-schedule";

interface GaugeDescriptor {
  id: string;
  label: string;
  value: string;
  fraction: number;
  color: Color.ColorLike;
  icon: Image.ImageLike;
  tooltip: string;
}

export default function PrayerProgressWidget() {
  const { state, retry } = usePrayerSchedule("minute");
  const { language } = state.settings;
  const strings = getStrings(language);

  if (state.status === "no-location" || state.status === "invalid-coordinates") {
    const title = rtlDisplay(
      state.status === "no-location" ? strings.noLocationTitle : strings.invalidCoordsTitle,
      language,
    );
    const subtitle = rtlDisplay(
      state.status === "no-location" ? strings.noLocationSubtitle : strings.invalidCoordsSubtitle,
      language,
    );
    return (
      <Widget.Gauges
        variant="ring"
        isLoading={false}
        actions={
          <ActionPanel>
            <OpenPreferencesAction language={language} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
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
            <RetryAction language={language} onRetry={retry} />
            <OpenPreferencesAction language={language} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState
          title={rtlDisplay(strings.calcErrorTitle, language)}
          subtitle={rtlDisplay(strings.calcErrorSubtitle, language)}
        />
      </Widget.Gauges>
    );
  }

  const { nextPrayer } = state.snapshot;
  const nextPrayerName = getPrayerName(nextPrayer.key, language, {
    date: nextPrayer.date,
    fridayJumah: state.settings.fridayJumah,
  });
  const untilNextLabel = getUntilLabel(nextPrayerName, language);
  const nextValue = formatRelativeDuration(nextPrayer.remainingMs, state.settings, "gauge");
  const nextClock = formatClockTime(nextPrayer.time, state.settings);
  const pct = `${Math.round(nextPrayer.fraction * 100)}%`;

  const hasPrevious =
    nextPrayer.previousPrayerKey !== null && nextPrayer.previousPrayerTime !== null && nextPrayer.elapsedMs !== null;

  let previousGauge: GaugeDescriptor | null = null;
  if (hasPrevious) {
    const previousPrayerName = getPrayerName(nextPrayer.previousPrayerKey!, language, {
      date: nextPrayer.previousPrayerDate ?? undefined,
      fridayJumah: state.settings.fridayJumah,
    });
    const sincePreviousLabel = getSinceLabel(previousPrayerName, language);
    const elapsedValue = formatElapsedDuration(nextPrayer.elapsedMs!, state.settings);
    const previousClock = formatClockTime(nextPrayer.previousPrayerTime!, state.settings);

    previousGauge = {
      id: "since-previous",
      label: rtlDisplay(sincePreviousLabel, language),
      value: rtlDisplay(elapsedValue, language),
      fraction: nextPrayer.fraction,
      color: Color.PrimaryText,
      icon: getGaugePrayerIcon(nextPrayer.previousPrayerKey!),
      tooltip: joinDisplayParts(
        [previousPrayerName, `${previousClock} (${pct})`, `${untilNextLabel}: ${nextValue}`],
        " · ",
        language,
      ),
    };
  }

  const nextGauge: GaugeDescriptor = {
    id: "next-prayer",
    label: rtlDisplay(untilNextLabel, language),
    value: rtlDisplay(nextValue, language),
    fraction: nextPrayer.fraction,
    color: ACCENT_COLOR,
    icon: getGaugePrayerIcon(nextPrayer.key),
    tooltip: joinDisplayParts([nextPrayerName, `${nextClock} (${pct})`], " · ", language),
  };

  // LTR (English): Previous (left) -> Next (right). RTL (Arabic): Next (left) <- Previous (right).
  const orderedGauges = orderProgressGauges(previousGauge, nextGauge, language);

  return (
    <Widget.Gauges
      variant="ring"
      isLoading={false}
      actions={
        <ActionPanel>
          <OpenTodayCommandAction language={language} />
          <OpenPreferencesAction language={language} />
        </ActionPanel>
      }
    >
      {/*
        Per @raycast/api@2.16.2 GaugesItemProps: when a ring gauge has an icon, Raycast displays
        `value` and `subtitle` beside the ring and moves `title` to the hover tooltip.
        Passing the label to both keeps it visible beside the ring.
      */}
      {orderedGauges.map((gauge) => (
        <Widget.Gauges.Item
          key={gauge.id}
          id={gauge.id}
          title={gauge.label}
          subtitle={gauge.label}
          value={gauge.value}
          fraction={gauge.fraction}
          color={gauge.color}
          icon={gauge.icon}
          tooltip={gauge.tooltip}
        />
      ))}
    </Widget.Gauges>
  );
}
