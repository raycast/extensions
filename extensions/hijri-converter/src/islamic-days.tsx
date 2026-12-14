import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  environment,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { calendarFile, countdown, dayTitle, Observance, upcomingDays } from "./observances";
import { selectedCalendar } from "./preferences";
import { formatGregorianDate, formatHijriDate, getTodayGregorian } from "./utils";

async function addToCalendar(event: Observance) {
  try {
    const path = join(environment.supportPath, `islamic-day-${event.hijri.month}-${event.hijri.day}.ics`);
    await writeFile(path, calendarFile(event), "utf8");
    await open(path, "com.apple.iCal");
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Could not open Calendar", message: String(error) });
  }
}

export default function Command() {
  const events = upcomingDays(getTodayGregorian(), selectedCalendar());
  return (
    <List searchBarPlaceholder="Search Islamic days or dates…">
      {events.map((event, i) => {
        const hijri = formatHijriDate(event.hijri);
        const date = formatGregorianDate(event.gregorian, false);
        const title = dayTitle(event);
        const text = `${title} — ${hijri} (${date})`;
        return (
          <List.Item
            key={event.name}
            title={event.name}
            subtitle={{ value: hijri, tooltip: event.source }}
            keywords={[...event.keywords, hijri, date]}
            icon={{
              source: event.evening ? Icon.Moon : event.name.startsWith("Eid") ? Icon.Stars : Icon.Calendar,
              tintColor: i === 0 ? Color.Green : Color.SecondaryText,
            }}
            accessories={[
              ...(event.evening ? [{ text: "Evening", tooltip: "Starts at sunset on this date" }] : []),
              { text: date, tooltip: formatGregorianDate(event.gregorian) },
              {
                tag: { value: countdown(event.days), color: i === 0 ? Color.Green : Color.SecondaryText },
                tooltip: event.source,
              },
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section title={`${event.source} · Local observance may vary`}>
                  <Action.CopyToClipboard title="Copy Event and Dates" content={text} />
                  <Action title="Add to Calendar" icon={Icon.Calendar} onAction={() => addToCalendar(event)} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.CopyToClipboard title="Copy Gregorian Date" content={date} />
                  <Action.CopyToClipboard title="Copy Hijri Date" content={hijri} />
                  <Action title="Change Calendar" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
