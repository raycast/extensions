import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { getCurrentAndNextPrayer, loadStoredPrayerTime } from "../lib/prayer-times";

const prayerIcons: Record<string, string> = {
  Imsak: "🌙",
  Subuh: "🌅",
  Syuruk: "🌄",
  Zohor: "☀️",
  Asar: "🌤️",
  Maghrib: "🌇",
  Isya: "🌃",
};

export default function TodayPrayers() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const malaysiaDateParts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "short",
      day: "2-digit",
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  const malaysiaDate = `${malaysiaDateParts.day}-${malaysiaDateParts.month}-${malaysiaDateParts.year}`;

  const { data, isLoading, revalidate } = usePromise(
    (date: string) => loadStoredPrayerTime({ showErrorToast: false }, date),
    [malaysiaDate],
  );

  const items = data?.prayerTime?.items ?? [];
  const { current, next } = getCurrentAndNextPrayer(items, now);
  const startIndex = current ? Math.max(items.indexOf(current), 0) : 0;
  const orderedItems = [...items.slice(startIndex), ...items.slice(0, startIndex)];

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open Waktu Solat"
            icon={Icon.Clock}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload Prayer Times" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Prayer times unavailable" subtitle="Open Waktu Solat or reload the widget" />
      {orderedItems.map((item) => {
        let accessory: Widget.Accessory | undefined;
        if (item === current) {
          accessory = {
            icon: { source: Icon.CircleProgress50, tintColor: Color.Blue },
            tooltip: "Current prayer",
          };
        }
        if (item === next) {
          accessory = {
            icon: { source: Icon.ArrowRight, tintColor: Color.Green },
            tooltip: "Next prayer",
          };
        }

        return (
          <Widget.List.Item
            key={item.label}
            title={item.label}
            subtitle={item === orderedItems[0] ? `${item.value} · ${data?.zoneId}` : item.value}
            icon={prayerIcons[item.label]}
            accessories={accessory ? [accessory] : []}
          />
        );
      })}
    </Widget.List>
  );
}
