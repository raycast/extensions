import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { ACCENT, COLORS, UNROLL_URL } from "../lib/brand";
import { errorText, usePrayerData, useNow } from "../lib/data";
import { clock, shortDate } from "../lib/format";
import { RAMADAN } from "../lib/hijri";
import { whereNow } from "../lib/schedule";
import { ramadanStart } from "../lib/times";

const DAY_MS = 24 * 60 * 60 * 1000;
/** For a Ramadan timer that has no time to count to yet. */
const TIMES_EMPTY = { title: "No times yet", subtitle: "They load when you're online" };

const daysBetween = (fromKey: string, toKey: string) =>
  Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / DAY_MS);

export default function RamadanWidget() {
  const { data, isLoading, error, revalidate } = usePrayerData();
  const now = useNow(data?.days, 60000);
  const where = data ? whereNow(data.days, now) : undefined;
  const today = where?.today;
  const hijri = today?.hijri;
  const year = hijri ? (hijri.month < RAMADAN ? hijri.year : hijri.year + 1) : undefined;
  const start = useCachedPromise(async (y: number) => ramadanStart(y), [year ?? 0], {
    execute: year !== undefined && hijri?.month !== RAMADAN,
    onError: () => {},
  });

  const actions = (
    <ActionPanel>
      <Action
        title="Show Monthly Timetable"
        icon={Icon.Calendar}
        onAction={() => launchCommand({ name: "monthly-timetable", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Show Prayer Times"
        icon={Icon.List}
        onAction={() => launchCommand({ name: "prayer-times", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Reload"
        icon={Icon.ArrowClockwise}
        onAction={() => {
          revalidate();
          start.revalidate();
        }}
      />
      <Action title="Change City" icon={Icon.Pin} onAction={openExtensionPreferences} />
      <Action.OpenInBrowser title="Get Unroll for iPhone" icon={Icon.Mobile} url={UNROLL_URL} />
    </ActionPanel>
  );

  // In Ramadan: count down to iftar during the fast, and to the end of suhoor at night.
  if (today && hijri?.month === RAMADAN && where && data) {
    const fajr = new Date(today.times.fajr);
    const maghrib = new Date(today.times.maghrib);
    const index = data.days.indexOf(today);
    const yesterday = data.days[index - 1];
    const tomorrow = where.tomorrow;
    if (now < fajr || now < maghrib) {
      const fasting = now >= fajr;
      return (
        <Widget.Timer
          isLoading={isLoading}
          title={fasting ? "Iftar" : "Suhoor Ends"}
          subtitle={
            fasting
              ? `Maghrib at ${clock(today.times.maghrib)}, day ${hijri.day} of Ramadan`
              : `Fajr at ${clock(today.times.fajr)}, day ${hijri.day} of Ramadan`
          }
          endsAt={fasting ? maghrib : fajr}
          duration={
            fasting
              ? maghrib.getTime() - fajr.getTime()
              : yesterday
                ? fajr.getTime() - new Date(yesterday.times.maghrib).getTime()
                : undefined
          }
          color={fasting ? COLORS.maghrib : COLORS.fajr}
          actions={actions}
        >
          <Widget.EmptyState title={TIMES_EMPTY.title} subtitle={TIMES_EMPTY.subtitle} />
        </Widget.Timer>
      );
    }
    if (tomorrow?.hijri.month === RAMADAN) {
      return (
        <Widget.Timer
          isLoading={isLoading}
          title="Suhoor Ends"
          subtitle={`Fajr at ${clock(tomorrow.times.fajr)}, day ${tomorrow.hijri.day} of Ramadan`}
          endsAt={new Date(tomorrow.times.fajr)}
          duration={new Date(tomorrow.times.fajr).getTime() - maghrib.getTime()}
          color={COLORS.fajr}
          actions={actions}
        >
          <Widget.EmptyState title={TIMES_EMPTY.title} subtitle={TIMES_EMPTY.subtitle} />
        </Widget.Timer>
      );
    }
    return (
      <Widget.Status
        isLoading={isLoading}
        title="Eid al-Fitr is expected tomorrow"
        subtitle="Depending on the moon"
        actions={actions}
      />
    );
  }

  if (hijri?.month === RAMADAN + 1 && hijri.day <= 3) {
    return (
      <Widget.Status isLoading={isLoading} title="Eid Mubarak" subtitle={`${hijri.day} Shawwal`} actions={actions} />
    );
  }

  const empty = error
    ? errorText(error)
    : start.error
      ? { title: "Couldn't load the date", subtitle: "Check your connection and try again" }
      : { title: "No dates yet", subtitle: "They load when you're online" };
  const days = today && start.data ? daysBetween(today.dateKey, start.data) : undefined;

  return (
    <Widget.Stats isLoading={isLoading || start.isLoading} actions={actions}>
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {days !== undefined && start.data && (
        <Widget.Stats.Item
          title={days === 1 ? "day until Ramadan" : "days until Ramadan"}
          value={String(days)}
          fraction={Math.max(0, Math.min(1, 1 - days / 354))}
          color={ACCENT}
          tooltip={`Expected to begin ${shortDate(start.data)}, depending on the moon`}
        />
      )}
      {days !== undefined && start.data && (
        <Widget.Stats.Item title="First fast, expected" value={shortDate(start.data)} />
      )}
    </Widget.Stats>
  );
}
