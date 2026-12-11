import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { CommonActions } from "./lib/actions";
import { ACCENT, NAMES, eventIcon } from "./lib/brand";
import { errorText, loadSettings } from "./lib/data";
import { clock, shortDate } from "./lib/format";
import { HIJRI_MONTHS, RAMADAN } from "./lib/hijri";
import type { Place } from "./lib/location";
import { placeDateKey } from "./lib/schedule";
import { EVENTS, getMonth, type Day } from "./lib/times";
import { dayText } from "./lib/text";

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Date(Date.UTC(2026, i, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }),
);

/** This month and the next five, as "2026-12". */
function monthOptions(now = new Date()): { value: string; title: string }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    return {
      value: `${d.getFullYear()}-${d.getMonth() + 1}`,
      title: `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`,
    };
  });
}

function monthText(days: Day[], place: Place, title: string): string {
  const header = ["Date", ...EVENTS.map((e) => NAMES[e])].join("\t");
  const rows = days.map((d) => [shortDate(d.dateKey), ...EVENTS.map((e) => clock(d.times[e]))].join("\t"));
  return [`Prayer times in ${place.name}, ${title}`, header, ...rows].join("\n");
}

function monthCsv(days: Day[]): string {
  const header = ["date", "hijri", ...EVENTS].join(",");
  const rows = days.map((d) =>
    [
      d.dateKey,
      `${d.hijri.day} ${HIJRI_MONTHS[d.hijri.month - 1]} ${d.hijri.year}`,
      ...EVENTS.map((e) => d.times[e].slice(11, 16)),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}

/** The command: Raycast shows the command's own title above it. */
export default function MonthlyTimetable() {
  return <Timetable />;
}

/**
 * The months. `pushed` when opened from Show Prayer Times, where the place goes in the title, since that is the
 * only place it would show.
 */
export function Timetable({ pushed = false }: { pushed?: boolean }) {
  const options = monthOptions();
  const [month, setMonth] = useState(options[0].value);
  const [year, m] = month.split("-").map(Number);
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (y: number, mo: number) => {
      const { place, calc } = await loadSettings();
      return { place, days: await getMonth(place, calc, y, mo) };
    },
    [year, m],
    { keepPreviousData: true, onError: () => {} },
  );
  const title = options.find((o) => o.value === month)?.title ?? "";
  const todayKey = data ? placeDateKey(data.days, new Date()) : undefined;
  const text = error ? errorText(error) : undefined;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={pushed && data ? `Prayer Times in ${data.place.name}` : undefined}
      searchBarPlaceholder="Filter days, like Friday or Ramadan"
      selectedItemId={todayKey}
      searchBarAccessory={
        <List.Dropdown tooltip="Month" value={month} onChange={setMonth}>
          {options.map((o) => (
            <List.Dropdown.Item key={o.value} title={o.title} value={o.value} />
          ))}
        </List.Dropdown>
      }
    >
      {text && !data ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={text.title}
          description={text.subtitle}
          actions={
            <ActionPanel>
              <CommonActions onReload={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={data ? `${title} in ${data.place.name}` : title}
          subtitle={data ? `${data.days.length} days` : undefined}
        >
          {data?.days.map((day) => {
            const isToday = day.dateKey === todayKey;
            const ramadan = day.hijri.month === RAMADAN;
            const hijri = `${day.hijri.day} ${HIJRI_MONTHS[day.hijri.month - 1]}`;
            return (
              <List.Item
                key={day.dateKey}
                id={day.dateKey}
                title={shortDate(day.dateKey)}
                subtitle={isToday ? `Today, ${hijri}` : hijri}
                keywords={[hijri, ...(ramadan ? ["Ramadan"] : []), ...(isToday ? ["today"] : [])]}
                icon={
                  ramadan
                    ? eventIcon("isha")
                    : isToday
                      ? { source: Icon.CircleFilled, tintColor: ACCENT }
                      : { source: Icon.Dot, tintColor: Color.SecondaryText }
                }
                accessories={EVENTS.map((name) => ({
                  icon: eventIcon(name),
                  text: clock(day.times[name]),
                  tooltip: NAMES[name],
                }))}
                actions={
                  data && (
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action.CopyToClipboard title="Copy Day" content={dayText(day, data.place)} />
                        <Action.CopyToClipboard
                          title="Copy Month"
                          content={monthText(data.days, data.place, title)}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action.CopyToClipboard title="Copy Month as CSV" content={monthCsv(data.days)} />
                      </ActionPanel.Section>
                      <CommonActions onReload={revalidate} />
                    </ActionPanel>
                  )
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
