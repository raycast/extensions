import { MenuBarExtra, Icon, Clipboard, showHUD, openExtensionPreferences } from "@raycast/api";
import {
  convertGregorianToHijri,
  getTodayGregorian,
  formatHijriDate,
  formatGregorianDate,
  getDayName,
  calendarLabel,
} from "./utils";

import { selectedCalendar, openDays, openView } from "./preferences";
import { countdown, dayTitle, upcomingDays } from "./observances";

export default function Command() {
  const calendar = selectedCalendar();
  const gregorian = getTodayGregorian();
  const dayName = getDayName(gregorian);
  const hijri = convertGregorianToHijri(gregorian, calendar);
  const next = upcomingDays(gregorian, calendar)[0];

  const hijriFormatted = formatHijriDate(hijri);
  const gregorianFormatted = formatGregorianDate(gregorian, false);

  // Menu bar shows short Hijri date
  const shortMonths = [
    "Muh",
    "Saf",
    "Rab I",
    "Rab II",
    "Jum I",
    "Jum II",
    "Raj",
    "Sha",
    "Ram",
    "Shaw",
    "Dhu Q",
    "Dhu H",
  ];
  const menuBarTitle = `${hijri.day} ${shortMonths[hijri.month - 1]} ${hijri.year}`;

  async function copyText(text: string, message: string) {
    try {
      await Clipboard.copy(text);
      await showHUD(message);
    } catch {
      await showHUD("Could not copy to clipboard");
    }
  }

  return (
    <MenuBarExtra
      icon={Icon.Calendar}
      title={menuBarTitle}
      tooltip={`${hijriFormatted} · ${calendarLabel(hijri, calendar)}`}
    >
      <MenuBarExtra.Section title="Today's Hijri Date">
        <MenuBarExtra.Item
          title={hijriFormatted}
          icon={Icon.Calendar}
          onAction={() => copyText(hijriFormatted, "Hijri date copied!")}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Islamic Days">
        <MenuBarExtra.Item title={`${dayTitle(next)} · ${countdown(next.days)}`} icon={Icon.Moon} onAction={openDays} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section title="Gregorian Date">
        <MenuBarExtra.Item
          title={gregorianFormatted}
          icon={Icon.Calendar}
          onAction={() => copyText(gregorianFormatted, "Gregorian date copied!")}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title={dayName}>
        <MenuBarExtra.Item
          title="Copy Day Name"
          icon={Icon.Clock}
          onAction={() => copyText(dayName, "Day name copied!")}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Copy Both Dates"
          icon={Icon.Clipboard}
          shortcut={{ modifiers: ["cmd"], key: "c" }}
          onAction={() => copyText(`${hijriFormatted}\n${gregorianFormatted}`, "Both dates copied!")}
        />
        <MenuBarExtra.Item
          title="Hijri Calendar"
          icon={Icon.List}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
          onAction={() => openView("hijri-calendar")}
        />
        <MenuBarExtra.Item
          title="Convert Hijri to Gregorian"
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd"], key: "1" }}
          onAction={() => openView("convert-date")}
        />
        <MenuBarExtra.Item
          title="Convert Gregorian to Hijri"
          icon={Icon.ArrowLeft}
          shortcut={{ modifiers: ["cmd"], key: "2" }}
          onAction={() => openView("gregorian-to-hijri")}
        />
        <MenuBarExtra.Item
          title="Show Today's Date"
          icon={Icon.Calendar}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => openView("show-today")}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Extension Settings…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
