import { Action, ActionPanel, getPreferenceValues, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction, RetryAction } from "../lib/actions";
import { formatClockTime, formatRelativeDuration } from "../lib/format";
import { getPrayerName, getStrings } from "../lib/i18n";
import { getTodayWidgetRows } from "../lib/prayer-times";
import { parseTodayWidgetOrder } from "../lib/preferences";
import { rtlDisplay } from "../lib/rtl";
import { ACCENT_COLOR, getPrayerIcon } from "../lib/theme";
import { usePrayerSchedule } from "../lib/use-prayer-schedule";

interface TodayWidgetPreferences {
  order?: string;
}

export default function TodayWidget() {
  const { state, retry } = usePrayerSchedule("minute");
  const widgetPrefs = getPreferenceValues<TodayWidgetPreferences>();
  const order = parseTodayWidgetOrder(widgetPrefs.order);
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
      <Widget.List
        layout="rows"
        isLoading={false}
        actions={
          <ActionPanel>
            <OpenPreferencesAction language={language} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title={title} subtitle={subtitle} />
      </Widget.List>
    );
  }

  if (state.status === "error") {
    return (
      <Widget.List
        layout="rows"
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
      </Widget.List>
    );
  }

  const rows = getTodayWidgetRows(state.snapshot, order);

  return (
    <Widget.List
      layout="rows"
      isLoading={false}
      actions={
        <ActionPanel>
          <OpenTodayCommandAction language={language} />
          <OpenPreferencesAction language={language} />
        </ActionPanel>
      }
    >
      {rows.map((row) => {
        const prayerName = getPrayerName(row.key, language, {
          date: row.date,
          fridayJumah: state.settings.fridayJumah,
        });
        const clockTime = formatClockTime(row.time, state.settings);
        const subtitle =
          row.state === "next" && row.remainingMs !== null
            ? {
                value: rtlDisplay(formatRelativeDuration(row.remainingMs, state.settings, "relative"), language),
                color: ACCENT_COLOR,
              }
            : undefined;

        return (
          <Widget.List.Item
            key={row.key}
            id={row.key}
            title={rtlDisplay(prayerName, language)}
            subtitle={subtitle}
            icon={getPrayerIcon(row.key, row.state)}
            accessories={[{ text: rtlDisplay(clockTime, language) }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title={strings.copyTime} content={`${prayerName}: ${clockTime}`} />
                <OpenTodayCommandAction language={language} />
                <OpenPreferencesAction language={language} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
