import { Action, ActionPanel, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction, RetryAction } from "../lib/actions";
import { formatClockTime, formatNextPrayerSubtitle } from "../lib/format";
import { getPrayerName, getStrings } from "../lib/i18n";
import { rtlDisplay } from "../lib/rtl";
import { ACCENT_COLOR } from "../lib/theme";
import { usePrayerSchedule } from "../lib/use-prayer-schedule";

export default function NextPrayerWidget() {
  const { state, retry } = usePrayerSchedule("transition");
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
      <Widget.Timer
        title={title}
        isLoading={false}
        actions={
          <ActionPanel>
            <OpenPreferencesAction language={language} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
      </Widget.Timer>
    );
  }

  if (state.status === "error" || !state.snapshot.nextPrayer) {
    const errorTitle = rtlDisplay(strings.calcErrorTitle, language);
    const errorSubtitle = rtlDisplay(strings.calcErrorSubtitle, language);
    return (
      <Widget.Timer
        title={errorTitle}
        isLoading={false}
        actions={
          <ActionPanel>
            <RetryAction language={language} onRetry={retry} />
            <OpenPreferencesAction language={language} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={errorTitle} subtitle={errorSubtitle} />
      </Widget.Timer>
    );
  }

  const { nextPrayer } = state.snapshot;
  const prayerName = getPrayerName(nextPrayer.key, language, {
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
      title={rtlDisplay(prayerName, language)}
      subtitle={rtlDisplay(subtitle, language)}
      endsAt={nextPrayer.time}
      duration={nextPrayer.intervalDurationMs ?? undefined}
      color={ACCENT_COLOR}
      isLoading={false}
      actions={
        <ActionPanel>
          <OpenTodayCommandAction language={language} />
          <Action.CopyToClipboard title={strings.copyTime} content={copyValue} />
          <OpenPreferencesAction language={language} />
        </ActionPanel>
      }
    />
  );
}
