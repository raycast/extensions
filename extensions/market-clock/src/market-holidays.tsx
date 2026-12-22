import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { TimelineView } from "./components/TimelineView";
import { useFavorites, useMarketData, useMinute, useNow, usePreferences } from "./lib/data";
import {
  HolidayGroup,
  HOLIDAY_HORIZON_DAYS,
  hasHolidayCoverage,
  daysUntil,
  holidayGroups,
  holidayTimelineIds,
  inDays,
  keyLabel,
  marketsById,
} from "./lib/markets";
import { parseKey } from "./lib/schedule";
import { formatClock, systemTimeZone, shiftCalendarDays } from "./lib/time";

const SOON_DAYS = 7;

/** A Google Calendar link for an all-day event on the group's date. */
function googleCalendarUrl(group: HolidayGroup): string {
  const day = group.date.replace(/-/g, "");
  const { year, month, day: date } = parseKey(group.date);
  const end = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10).replace(/-/g, "");
  const codes = group.markets.map((m) => m.market.shortName).join(", ");
  const text =
    group.type === "early" ? `Early close · ${group.name} (${codes})` : `Markets closed · ${group.name} (${codes})`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(text)}&dates=${day}/${end}`;
}

export default function Command() {
  const { markets, calendars, isLoading } = useMarketData();
  const favorites = useFavorites();
  const { hourFormat } = usePreferences();
  const now = useMinute(useNow(60000));
  const localTimeZone = systemTimeZone();
  const [filter, setFilter] = useState("favorites");

  const { groups, partial } = useMemo(() => {
    const ids = filter === "all" ? markets.map((m) => m.id) : filter === "favorites" ? favorites.ids : [filter];
    const selected = marketsById(ids, markets);
    const partial = selected.filter((m) => !hasHolidayCoverage(calendars[m.calendar], m, now, HOLIDAY_HORIZON_DAYS));
    const groups = holidayGroups(selected, calendars, now, HOLIDAY_HORIZON_DAYS, localTimeZone).map((group) => ({
      ...group,
      days: daysUntil(group.date, now, localTimeZone),
    }));
    return { groups, partial };
  }, [filter, markets, favorites.ids, calendars, now, localTimeZone]);
  const soon = groups.filter((g) => g.days <= SOON_DAYS);
  const later = groups.filter((g) => g.days > SOON_DAYS);

  const warning = partial.length ? `Partial holiday data for ${partial.map((m) => m.shortName).join(", ")}` : undefined;

  const row = (group: HolidayGroup & { days: number }) => {
    const early = group.type === "early";
    const color = early ? Color.Yellow : Color.Red;
    const tag = early
      ? group.markets
          .map(
            ({ market, close }) =>
              `${market.shortName}${close ? ` ${formatClock(close, hourFormat, localTimeZone)}` : ""}`,
          )
          .join(" · ")
      : group.markets.map(({ market }) => market.shortName).join(" · ");
    return (
      <List.Item
        key={`${group.date}-${group.name}-${group.type}`}
        icon={{ source: early ? Icon.Clock : Icon.Calendar, tintColor: color }}
        title={early ? `Early close · ${group.name}` : group.name}
        subtitle={keyLabel(group.date)}
        keywords={group.markets.flatMap(({ market }) => [market.shortName, market.name, market.country])}
        accessories={[
          {
            tag: { value: tag, color },
            tooltip: early ? "Regular trading ends early, in your time" : "Closed all day",
          },
          { icon: Icon.Hourglass, text: inDays(group.days) },
        ]}
        actions={
          <ActionPanel>
            <Action.Push
              title="Show Day Timeline"
              icon={Icon.BarChart}
              target={
                <TimelineView
                  marketIds={holidayTimelineIds(group, favorites.ids)}
                  at={group.markets[0]?.close ?? shiftCalendarDays(now, group.days, localTimeZone)}
                />
              }
            />
            <Action.OpenInBrowser title="Add to Google Calendar" icon={Icon.Calendar} url={googleCalendarUrl(group)} />
            <Action.CopyToClipboard
              title="Copy Holiday"
              content={`${keyLabel(group.date)} · ${group.name}: ${tag}${early ? " (early close)" : " closed"}`}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={isLoading || favorites.isLoading}
      searchBarPlaceholder="Search holidays…"
      searchBarAccessory={
        <List.Dropdown tooltip="Exchange" storeValue onChange={setFilter}>
          <List.Dropdown.Item title="Favorite Exchanges" value="favorites" icon={Icon.Star} />
          <List.Dropdown.Item title="All Exchanges" value="all" icon={Icon.Globe} />
          <List.Dropdown.Section>
            {markets.map((m) => (
              <List.Dropdown.Item key={m.id} title={m.shortName} value={m.id} icon={m.flag} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Calendar}
        title="No upcoming holidays listed"
        description={warning ?? `No closures or early closes in the next ${HOLIDAY_HORIZON_DAYS} days.`}
      />
      <List.Section title={`Next ${SOON_DAYS} days`} subtitle={warning ?? String(soon.length)}>
        {soon.map(row)}
      </List.Section>
      <List.Section title="Later" subtitle={warning ?? String(later.length)}>
        {later.map(row)}
      </List.Section>
    </List>
  );
}
