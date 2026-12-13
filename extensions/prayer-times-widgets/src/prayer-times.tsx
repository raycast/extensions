import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { OpenPreferencesAction, OpenQiblaCommandAction, RetryAction } from "./lib/actions";
import { formatClockTime, formatDayScheduleText, formatRelativeDuration } from "./lib/format";
import { addCalendarDays, formatGregorianSubtitle, formatHijriDate, resolveHijriDisplay } from "./lib/hijri";
import { getMethodDisplayName, getPrayerName, getStrings } from "./lib/i18n";
import { joinDisplayParts, rtlDisplay } from "./lib/rtl";
import { ACCENT_COLOR, getPrayerIcon } from "./lib/theme";
import { ALL_PRAYER_KEYS, type PrayerRowState } from "./lib/types";
import { usePrayerSchedule } from "./lib/use-prayer-schedule";

export default function PrayerTimesCommand() {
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
      <List>
        <List.EmptyView
          icon={Icon.Pin}
          title={title}
          description={subtitle}
          actions={
            <ActionPanel>
              <OpenPreferencesAction language={language} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (state.status === "error") {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={rtlDisplay(strings.calcErrorTitle, language)}
          description={rtlDisplay(state.message || strings.calcErrorSubtitle, language)}
          actions={
            <ActionPanel>
              <RetryAction language={language} onRetry={retry} />
              <OpenPreferencesAction language={language} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const { snapshot, settings, location } = state;
  const nowMs = snapshot.now.getTime();
  const hijriToday = resolveHijriDisplay(snapshot.now, snapshot.today.times.maghrib, settings);
  const tomorrowHijriDate = formatHijriDate(
    addCalendarDays(snapshot.tomorrow.date, settings.hijriAdjustment),
    language,
    settings.arabicNumerals,
  );
  const tomorrowGregorian = formatGregorianSubtitle(snapshot.tomorrow.date, language, settings.arabicNumerals);

  const methodLabel = getMethodDisplayName(settings.method, language);
  const ramadanNote = settings.method === "UmmAlQura" && snapshot.today.isRamadan ? strings.ramadanRuleNote : undefined;
  const locationLabel = location.displayName || `${location.latitude.toFixed(2)}, ${location.longitude.toFixed(2)}`;

  const todaySectionSubtitle = joinDisplayParts(
    [hijriToday.hijriTitle, locationLabel, methodLabel, ramadanNote],
    " · ",
    language,
  );
  const tomorrowSectionSubtitle = joinDisplayParts([tomorrowHijriDate, tomorrowGregorian], " · ", language);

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
    <List navigationTitle={rtlDisplay(locationLabel, language)}>
      <List.Section title={rtlDisplay(strings.todaySection, language)} subtitle={todaySectionSubtitle}>
        {ALL_PRAYER_KEYS.map((key) => {
          const time = snapshot.today.times[key];
          const isNext =
            snapshot.nextPrayer !== null && !snapshot.nextPrayer.isTomorrow && snapshot.nextPrayer.key === key;
          const isPassed = !isNext && time !== null && time.getTime() <= nowMs;
          const rowState: PrayerRowState = isNext ? "next" : isPassed ? "passed" : "upcoming";

          const prayerName = getPrayerName(key, language, {
            date: snapshot.today.date,
            fridayJumah: settings.fridayJumah,
          });
          const clockTime = formatClockTime(time, settings);

          const accessories: List.Item.Accessory[] = [];
          if (isNext && snapshot.nextPrayer) {
            accessories.push({
              tag: {
                value: rtlDisplay(
                  formatRelativeDuration(snapshot.nextPrayer.remainingMs, settings, "relative"),
                  language,
                ),
                color: ACCENT_COLOR,
              },
            });
          } else if (isPassed) {
            accessories.push({
              tag: { value: rtlDisplay(strings.passedTag, language), color: Color.SecondaryText },
            });
          }
          accessories.push({
            text: { value: rtlDisplay(clockTime, language), color: isNext ? Color.Orange : Color.PrimaryText },
          });

          return (
            <List.Item
              key={`today-${key}`}
              title={rtlDisplay(prayerName, language)}
              icon={getPrayerIcon(key, rowState)}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title={strings.copyTime} content={`${prayerName}: ${clockTime}`} />
                  <Action.CopyToClipboard title={strings.copySchedule} content={todayClipboardSchedule} />
                  <OpenQiblaCommandAction language={language} />
                  <OpenPreferencesAction language={language} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      {(snapshot.today.sunnah.middleOfTheNight || snapshot.today.sunnah.lastThirdOfTheNight) && (
        <List.Section title={rtlDisplay(strings.sunnahSection, language)}>
          {snapshot.today.sunnah.middleOfTheNight && (
            <List.Item
              key="sunnah-middle"
              title={rtlDisplay(strings.middleOfNight, language)}
              icon={{ source: Icon.Moon, tintColor: Color.SecondaryText }}
              accessories={[
                { text: rtlDisplay(formatClockTime(snapshot.today.sunnah.middleOfTheNight, settings), language) },
              ]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title={strings.copyTime}
                    content={`${strings.middleOfNight}: ${formatClockTime(snapshot.today.sunnah.middleOfTheNight, settings)}`}
                  />
                  <OpenQiblaCommandAction language={language} />
                  <OpenPreferencesAction language={language} />
                </ActionPanel>
              }
            />
          )}
          {snapshot.today.sunnah.lastThirdOfTheNight && (
            <List.Item
              key="sunnah-last-third"
              title={rtlDisplay(strings.lastThirdOfNight, language)}
              icon={{ source: Icon.Stars, tintColor: Color.SecondaryText }}
              accessories={[
                { text: rtlDisplay(formatClockTime(snapshot.today.sunnah.lastThirdOfTheNight, settings), language) },
              ]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title={strings.copyTime}
                    content={`${strings.lastThirdOfNight}: ${formatClockTime(snapshot.today.sunnah.lastThirdOfTheNight, settings)}`}
                  />
                  <OpenQiblaCommandAction language={language} />
                  <OpenPreferencesAction language={language} />
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}

      <List.Section title={rtlDisplay(strings.tomorrowSection, language)} subtitle={tomorrowSectionSubtitle}>
        {ALL_PRAYER_KEYS.map((key) => {
          const time = snapshot.tomorrow.times[key];
          const isNext =
            snapshot.nextPrayer !== null && snapshot.nextPrayer.isTomorrow && snapshot.nextPrayer.key === key;
          const rowState: PrayerRowState = isNext ? "next" : "upcoming";

          const prayerName = getPrayerName(key, language, {
            date: snapshot.tomorrow.date,
            fridayJumah: settings.fridayJumah,
          });
          const clockTime = formatClockTime(time, settings);

          const accessories: List.Item.Accessory[] = [];
          if (isNext && snapshot.nextPrayer) {
            accessories.push({
              tag: {
                value: rtlDisplay(
                  formatRelativeDuration(snapshot.nextPrayer.remainingMs, settings, "relative"),
                  language,
                ),
                color: ACCENT_COLOR,
              },
            });
          }
          accessories.push({
            text: { value: rtlDisplay(clockTime, language), color: isNext ? Color.Orange : Color.PrimaryText },
          });

          return (
            <List.Item
              key={`tomorrow-${key}`}
              title={rtlDisplay(prayerName, language)}
              icon={getPrayerIcon(key, rowState)}
              accessories={accessories}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title={strings.copyTime} content={`${prayerName}: ${clockTime}`} />
                  <Action.CopyToClipboard title={strings.copySchedule} content={tomorrowClipboardSchedule} />
                  <OpenQiblaCommandAction language={language} />
                  <OpenPreferencesAction language={language} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
