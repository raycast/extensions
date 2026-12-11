import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";

import { CommonActions } from "./lib/actions";
import { COLORS, NAMES, eventIcon } from "./lib/brand";
import { errorText, usePrayerData, useNow } from "./lib/data";
import { clock, countdown, longDate } from "./lib/format";
import { METHOD_NAMES } from "./lib/methods";
import { whereNow, type Now } from "./lib/schedule";
import { EVENTS, hijriLabel, type Day, type EventName } from "./lib/times";
import { dayText } from "./lib/text";
import MonthlyTimetable from "./monthly-timetable";
import Qibla from "./qibla";

export default function PrayerTimes() {
  const { data, isLoading, error, revalidate } = usePrayerData();
  const now = useNow(data?.days, 30000);
  const where = data ? whereNow(data.days, now) : undefined;

  if (error && !data) {
    const text = errorText(error);
    return (
      <List>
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
      </List>
    );
  }

  const section = (day: Day | undefined, label: string) => {
    if (!day || !data || !where) return null;
    return (
      <List.Section
        title={`${label} in ${data.place.name}`}
        subtitle={`${longDate(day.dateKey)}, ${hijriLabel(day.hijri)}`}
      >
        {EVENTS.map((name) => row(day, name, where))}
      </List.Section>
    );
  };

  function row(day: Day, name: EventName, where: Now) {
    const iso = day.times[name];
    const at = new Date(iso);
    const passed = at <= now;
    const isCurrent = where.current?.iso === iso && name !== "sunrise";
    const isNext = where.next?.iso === iso;
    const accessories: List.Item.Accessory[] = [];
    if (isCurrent) accessories.push({ tag: { value: "Now", color: COLORS[name] } });
    if (isNext) accessories.push({ text: `in ${countdown(at.getTime() - now.getTime())}`, icon: Icon.Clock });
    accessories.push({
      text: { value: clock(iso), color: passed && !isCurrent ? Color.SecondaryText : Color.PrimaryText },
    });
    return (
      <List.Item
        key={name}
        id={iso}
        title={NAMES[name]}
        subtitle={name === "sunrise" && !passed ? "Fajr ends" : undefined}
        icon={eventIcon(name, passed && !isCurrent)}
        accessories={accessories}
        keywords={[clock(iso)]}
        actions={
          data && (
            <ActionPanel>
              <ActionPanel.Section>
                <Action.CopyToClipboard title="Copy Times" content={dayText(day, data.place)} />
                <Action.CopyToClipboard
                  title={`Copy ${NAMES[name]} Time`}
                  content={`${NAMES[name]} ${clock(iso)}`}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action.Push
                  title="Show Monthly Timetable"
                  icon={Icon.Calendar}
                  target={<MonthlyTimetable />}
                  shortcut={{ macOS: { modifiers: ["cmd"], key: "m" }, Windows: { modifiers: ["ctrl"], key: "m" } }}
                />
                <Action.Push
                  title="Find Qibla"
                  icon={Icon.Compass}
                  target={<Qibla />}
                  shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
                />
              </ActionPanel.Section>
              <CommonActions onReload={revalidate} />
            </ActionPanel>
          )
        }
      />
    );
  }

  const nextText =
    where?.nextPrayer &&
    `${NAMES[where.nextPrayer.name]} in ${countdown(where.nextPrayer.at.getTime() - now.getTime())}`;

  return (
    <List
      isLoading={isLoading}
      selectedItemId={where?.nextPrayer?.iso}
      searchBarPlaceholder={nextText ? `${nextText}. Filter prayers` : "Filter prayers"}
    >
      {section(where?.today, "Today")}
      {section(where?.tomorrow, "Tomorrow")}
      {data && (
        <List.Section title="Calculation">
          <List.Item
            title={METHOD_NAMES[data.calc.method] ?? "Custom"}
            subtitle={data.calc.school === 1 ? "Hanafi Asr" : "Standard Asr"}
            icon={Icon.Gear}
            accessories={[
              {
                text: data.place.approximate ? "Approximate location" : data.place.name,
                icon: Icon.Pin,
                tooltip: data.place.approximate ? "Set your city in the extension settings for exact times" : undefined,
              },
            ]}
            actions={
              <ActionPanel>
                <CommonActions onReload={revalidate} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
    </List>
  );
}
