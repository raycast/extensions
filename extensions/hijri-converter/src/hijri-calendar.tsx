import { List, Color, Icon, ActionPanel, Action } from "@raycast/api";
import {
  calendarLabel,
  convertGregorianToHijri,
  formatGregorianDate,
  formatHijriDate,
  getDayName,
  getTodayGregorian,
  gregorianToJdn,
  jdnToGregorian,
} from "./utils";
import { dayTitle, upcomingDays } from "./observances";
import { openDays, selectedCalendar } from "./preferences";

export default function Command() {
  const calendar = selectedCalendar();
  const today = getTodayGregorian();
  const start = gregorianToJdn(today);
  const events = upcomingDays(today, calendar);

  return (
    <List searchBarPlaceholder="Search the next 14 days…">
      {Array.from({ length: 14 }, (_, index) => {
        const gregorian = jdnToGregorian(start + index);
        const hijri = convertGregorianToHijri(gregorian, calendar);
        const hijriText = formatHijriDate(hijri);
        const date = formatGregorianDate(gregorian, false);
        const event = events.find((item) => item.days === index);
        const weekday = getDayName(gregorian);
        return (
          <List.Item
            key={start + index}
            icon={index === 0 ? { source: Icon.Star, tintColor: Color.Yellow } : event ? Icon.Moon : Icon.Calendar}
            title={hijriText}
            subtitle={index === 0 ? `Today · ${weekday}` : weekday}
            keywords={[weekday, date, ...(event ? [event.name, ...event.keywords] : [])]}
            accessories={[
              ...(event ? [{ tag: { value: dayTitle(event), color: Color.Green } }] : []),
              { text: date, tooltip: calendarLabel(hijri, calendar) },
            ]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Both Dates" content={`${hijriText} (${date})`} />
                <Action.CopyToClipboard title="Copy Hijri Date" content={hijriText} />
                <Action.CopyToClipboard title="Copy Gregorian Date" content={date} />
                <Action title="Open Islamic Days" icon={Icon.Moon} onAction={openDays} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
