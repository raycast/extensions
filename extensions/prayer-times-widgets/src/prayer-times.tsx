import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { OpenPreferencesAction, OpenQiblaCommandAction, RetryAction } from "./lib/actions";
import {
  formatClockTime,
  formatDayScheduleText,
  formatRelativeDuration,
  getMethodDisplayName,
  getPrayerName,
} from "./lib/format";
import { addCalendarDays, formatGregorianSubtitle, formatHijriDate, resolveHijriDisplay } from "./lib/hijri";
import { ACCENT_COLOR, getPrayerIcon } from "./lib/theme";
import { ALL_PRAYER_KEYS, type PrayerRowState } from "./lib/types";
import { usePrayerSchedule } from "./lib/use-prayer-schedule";

const SEARCH_PLACEHOLDER = "Search Prayer Times";

export default function PrayerTimesCommand() {
  const { state, retry } = usePrayerSchedule("minute");

  if (state.status === "no-location" || state.status === "invalid-coordinates") {
    const description =
      state.status === "no-location" ? "Choose a city in preferences" : "Check latitude and longitude";
    return (
      <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
        <List.EmptyView
          icon={Icon.Pin}
          title="Set your location"
          description={description}
          actions={
            <ActionPanel>
              <OpenPreferencesAction />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (state.status === "error") {
    return (
      <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't calculate times"
          description={state.message || "Press ↵ to retry"}
          actions={
            <ActionPanel>
              <RetryAction onRetry={retry} />
              <OpenPreferencesAction />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const { snapshot, settings, location } = state;
  const nowMs = snapshot.now.getTime();
  const hijriToday = resolveHijriDisplay(snapshot.now, snapshot.today.times.maghrib, settings);
  const tomorrowHijriDate = formatHijriDate(addCalendarDays(snapshot.tomorrow.date, settings.hijriAdjustment));
  const tomorrowGregorian = formatGregorianSubtitle(snapshot.tomorrow.date);

  const methodLabel = getMethodDisplayName(settings.method);
  const ramadanSuffix = settings.method === "UmmAlQura" && snapshot.today.isRamadan ? " · Ramadan (Isha +120m)" : "";
  const locationLabel = location.displayName || `${location.latitude.toFixed(2)}, ${location.longitude.toFixed(2)}`;

  const todaySectionSubtitle = `${hijriToday.hijriTitle} · ${locationLabel} · ${methodLabel}${ramadanSuffix}`;
  const tomorrowSectionSubtitle = `${tomorrowHijriDate} · ${tomorrowGregorian}`;

  const todayClipboardSchedule = formatDayScheduleText(
    snapshot.today,
    location.displayName,
    hijriToday.hijriTitle,
    settings,
  );
  const tomorrowClipboardSchedule = formatDayScheduleText(
    snapshot.tomorrow,
    location.displayName,
    tomorrowHijriDate,
    settings,
  );

  return (
    <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
      <List.Section title="Today" subtitle={todaySectionSubtitle}>
        {ALL_PRAYER_KEYS.map((key) => {
          const time = snapshot.today.times[key];
          const isNext =
            snapshot.nextPrayer !== null && !snapshot.nextPrayer.isTomorrow && snapshot.nextPrayer.key === key;
          const isPassed = !isNext && time !== null && time.getTime() <= nowMs;
          const rowState: PrayerRowState = isNext ? "next" : isPassed ? "passed" : "upcoming";

          const prayerName = getPrayerName(key, {
            date: snapshot.today.date,
            fridayJumah: settings.fridayJumah,
          });
          const clockTime = formatClockTime(time, settings);

          const accessories: List.Item.Accessory[] = [];
          if (isNext && snapshot.nextPrayer) {
            accessories.push({
              tag: {
                value: formatRelativeDuration(snapshot.nextPrayer.remainingMs, "relative"),
                color: ACCENT_COLOR,
              },
            });
          } else if (isPassed) {
            accessories.push({
              tag: { value: "Passed", color: Color.SecondaryText },
            });
          }
          accessories.push({
            text: { value: clockTime, color: isNext ? Color.Orange : Color.PrimaryText },
          });

          return (
            <List.Item
              key={`today-${key}`}
              title={prayerName}
              icon={getPrayerIcon(key, rowState)}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Time" content={`${prayerName}: ${clockTime}`} />
                  <Action.CopyToClipboard title="Copy Today's Schedule" content={todayClipboardSchedule} />
                  <OpenQiblaCommandAction />
                  <OpenPreferencesAction />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      {(snapshot.today.sunnah.middleOfTheNight || snapshot.today.sunnah.lastThirdOfTheNight) && (
        <List.Section title="Sunnah Times">
          {snapshot.today.sunnah.middleOfTheNight && (
            <List.Item
              key="sunnah-middle"
              title="Middle of the Night"
              icon={{ source: Icon.Moon, tintColor: Color.SecondaryText }}
              accessories={[{ text: formatClockTime(snapshot.today.sunnah.middleOfTheNight, settings) }]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Time"
                    content={`Middle of the Night: ${formatClockTime(snapshot.today.sunnah.middleOfTheNight, settings)}`}
                  />
                  <OpenQiblaCommandAction />
                  <OpenPreferencesAction />
                </ActionPanel>
              }
            />
          )}
          {snapshot.today.sunnah.lastThirdOfTheNight && (
            <List.Item
              key="sunnah-last-third"
              title="Last Third of the Night"
              icon={{ source: Icon.Stars, tintColor: Color.SecondaryText }}
              accessories={[{ text: formatClockTime(snapshot.today.sunnah.lastThirdOfTheNight, settings) }]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Time"
                    content={`Last Third of the Night: ${formatClockTime(snapshot.today.sunnah.lastThirdOfTheNight, settings)}`}
                  />
                  <OpenQiblaCommandAction />
                  <OpenPreferencesAction />
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}

      <List.Section title="Tomorrow" subtitle={tomorrowSectionSubtitle}>
        {ALL_PRAYER_KEYS.map((key) => {
          const time = snapshot.tomorrow.times[key];
          const isNext =
            snapshot.nextPrayer !== null && snapshot.nextPrayer.isTomorrow && snapshot.nextPrayer.key === key;
          const rowState: PrayerRowState = isNext ? "next" : "upcoming";

          const prayerName = getPrayerName(key, {
            date: snapshot.tomorrow.date,
            fridayJumah: settings.fridayJumah,
          });
          const clockTime = formatClockTime(time, settings);

          const accessories: List.Item.Accessory[] = [];
          if (isNext && snapshot.nextPrayer) {
            accessories.push({
              tag: {
                value: formatRelativeDuration(snapshot.nextPrayer.remainingMs, "relative"),
                color: ACCENT_COLOR,
              },
            });
          }
          accessories.push({
            text: { value: clockTime, color: isNext ? Color.Orange : Color.PrimaryText },
          });

          return (
            <List.Item
              key={`tomorrow-${key}`}
              title={prayerName}
              icon={getPrayerIcon(key, rowState)}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Time" content={`${prayerName}: ${clockTime}`} />
                  <Action.CopyToClipboard title="Copy Tomorrow's Schedule" content={tomorrowClipboardSchedule} />
                  <OpenQiblaCommandAction />
                  <OpenPreferencesAction />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
