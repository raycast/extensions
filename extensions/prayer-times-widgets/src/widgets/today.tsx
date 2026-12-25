import { Action, ActionPanel, getPreferenceValues, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction, RetryAction } from "../lib/actions";
import { formatClockTime, formatRelativeDuration, getPrayerName } from "../lib/format";
import { getTodayWidgetRows } from "../lib/prayer-times";
import { parseTodayWidgetOrder } from "../lib/preferences";
import { ACCENT_COLOR, getPrayerIcon } from "../lib/theme";
import { usePrayerSchedule } from "../lib/use-prayer-schedule";

export default function TodayWidget() {
  const { state, retry } = usePrayerSchedule("minute");
  const widgetPrefs = getPreferenceValues<Preferences.Widgets.Today>();
  const order = parseTodayWidgetOrder(widgetPrefs.order);

  if (state.status === "no-location" || state.status === "invalid-coordinates") {
    const subtitle = state.status === "no-location" ? "Choose a city in preferences" : "Check latitude and longitude";
    return (
      <Widget.List
        layout="rows"
        isLoading={false}
        actions={
          <ActionPanel>
            <OpenPreferencesAction />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Set your location" subtitle={subtitle} />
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
            <RetryAction onRetry={retry} />
            <OpenPreferencesAction />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Couldn't calculate times" subtitle="Press ↵ to retry" />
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
          <OpenTodayCommandAction />
          <OpenPreferencesAction />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No prayer times" subtitle="Choose a city in preferences" />
      {rows.map((row) => {
        const prayerName = getPrayerName(row.key, {
          date: row.date,
          fridayJumah: state.settings.fridayJumah,
        });
        const clockTime = formatClockTime(row.time, state.settings);
        const subtitle =
          row.state === "next" && row.remainingMs !== null
            ? {
                value: formatRelativeDuration(row.remainingMs, "relative"),
                color: ACCENT_COLOR,
              }
            : undefined;

        return (
          <Widget.List.Item
            key={row.key}
            id={row.key}
            title={prayerName}
            subtitle={subtitle}
            icon={getPrayerIcon(row.key, row.state)}
            accessories={[{ text: clockTime }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Time" content={`${prayerName}: ${clockTime}`} />
                <OpenTodayCommandAction />
                <OpenPreferencesAction />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
