import { ActionPanel, Action, Icon, Widget } from "@raycast/api";
import { countdown, dayTitle, upcomingDays } from "../observances";
import { openDays, selectedCalendar } from "../preferences";
import { convertGregorianToHijri, formatHijriDate, getTodayGregorian } from "../utils";

export default function HijriToday() {
  const calendar = selectedCalendar();
  const today = getTodayGregorian();
  const title = formatHijriDate(convertGregorianToHijri(today, calendar));
  const next = upcomingDays(today, calendar)[0];
  return (
    <Widget.Status
      isLoading={false}
      title={title}
      subtitle={`${dayTitle(next)} · ${countdown(next.days)}`}
      actions={
        <ActionPanel>
          <Action title="Open Islamic Days" icon={Icon.Calendar} onAction={openDays} />
          <Action.CopyToClipboard title="Copy Hijri Date" content={title} />
        </ActionPanel>
      }
    />
  );
}
