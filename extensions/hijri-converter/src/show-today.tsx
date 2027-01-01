import { ActionPanel, Action, Detail, Icon, openExtensionPreferences } from "@raycast/api";
import {
  calendarLabel,
  convertGregorianToHijri,
  formatGregorianDate,
  formatHijriDate,
  getTodayGregorian,
  getDayName,
  numericDate,
} from "./utils";
import { countdown, dayTitle, upcomingDays } from "./observances";
import { openDays, selectedCalendar } from "./preferences";

export default function Command() {
  const calendar = selectedCalendar();
  const today = getTodayGregorian();
  const hijri = convertGregorianToHijri(today, calendar);
  const date = formatGregorianDate(today, false);
  const hijriDate = formatHijriDate(hijri);
  const next = upcomingDays(today, calendar)[0];
  const markdown = `# ${hijriDate}
${getDayName(today)}, ${date} · ${calendarLabel(hijri, calendar)}

\`${numericDate(hijri)} AH\`  ·  \`${numericDate(today)} CE\`

---

### ${dayTitle(next)} · ${countdown(next.days)}
${formatGregorianDate(next.gregorian)} · ${formatHijriDate(next.hijri)}`;

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy Hijri Date"
            content={hijriDate}
            shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
          />
          <Action.CopyToClipboard
            title="Copy Gregorian Date"
            content={date}
            shortcut={{ modifiers: ["cmd"], key: "g" }}
          />
          <Action.CopyToClipboard
            title="Copy Both Dates"
            content={`${hijriDate}\n${date}`}
            shortcut={{ modifiers: ["cmd"], key: "c" }}
          />
          <Action.CopyToClipboard title="Copy Numeric Hijri Date" content={numericDate(hijri)} />
          <Action.CopyToClipboard title="Copy ISO Gregorian Date" content={numericDate(today)} />
          <Action title="Open Islamic Days" icon={Icon.Moon} onAction={openDays} />
          <Action title="Change Calendar" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
