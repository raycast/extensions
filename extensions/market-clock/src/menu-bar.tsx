import { statusTag } from "./lib/colors";
import { Icon, MenuBarExtra, getPreferenceValues, openCommandPreferences } from "@raycast/api";
import { openCommand } from "./lib/commands";
import { shortCountdown } from "./lib/copy";
import { useFavorites, useMarketData, usePreferences } from "./lib/data";
import { timeLeft } from "./lib/events";
import { clockOrDay, isExtended, isOpen, marketsById, toEntries } from "./lib/markets";
import { MarketStatus } from "./lib/schedule";
import { HourFormat, systemTimeZone } from "./lib/time";
import { SESSION_COLORS } from "./lib/timeline";

type TitleStyle = "open-count" | "first-market" | "icon";

/** "Open · 2h 14m", "Closed · 09:15", "Holiday · Mon 28 Dec · 20:00" */
function itemSubtitle(status: MarketStatus, now: Date, hourFormat: HourFormat): string {
  const label = statusTag(status).value;
  const next = status.nextEvent;
  if (!next) return label;
  if (next.kind === "close") return `${label} · ${timeLeft(next, now)}`;
  return `${label} · ${clockOrDay(next.at, now, hourFormat, systemTimeZone())}`;
}

export default function Command() {
  const { markets, calendars, isLoading } = useMarketData();
  const favorites = useFavorites();
  const { menuBarTitle } = getPreferenceValues<{ menuBarTitle: TitleStyle }>();
  const { hourFormat } = usePreferences();
  const now = new Date();

  const entries = toEntries(marketsById(favorites.ids, markets), calendars, now);
  const openCount = entries.filter((e) => isOpen(e.status)).length;
  const extendedCount = entries.filter((e) => isExtended(e.status)).length;

  let title: string | undefined;
  if (menuBarTitle === "open-count" && entries.length) title = `${openCount}/${entries.length} open`;
  if (menuBarTitle === "first-market" && entries[0]) {
    const { market, status } = entries[0];
    title = `${market.shortName} ${shortCountdown(status, now) ?? status.label}`;
  }

  const icon = {
    source: openCount ? Icon.CircleFilled : extendedCount ? Icon.CircleProgress50 : Icon.Circle,
    tintColor: openCount ? SESSION_COLORS.regular : extendedCount ? SESSION_COLORS.pre : undefined,
  };

  const openList = () => openCommand("market-clock");

  return (
    <MenuBarExtra icon={icon} title={title} tooltip="Market Clock" isLoading={isLoading || favorites.isLoading}>
      {entries.length === 0 && <MenuBarExtra.Item title="No favorite markets" />}
      <MenuBarExtra.Section title="Markets">
        {entries.map(({ market, status }) => (
          <MenuBarExtra.Item
            key={market.id}
            icon={{
              source: status.kind === "closed" ? Icon.CircleDisabled : Icon.CircleFilled,
              tintColor: SESSION_COLORS[status.kind],
            }}
            title={market.shortName}
            subtitle={itemSubtitle(status, now, hourFormat)}
            tooltip={`${market.name} · ${status.label}`}
            onAction={openList}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Market Timeline"
          icon={Icon.BarChart}
          onAction={() => openCommand("market-timeline")}
        />
        <MenuBarExtra.Item
          title="Market Holidays"
          icon={Icon.Calendar}
          onAction={() => openCommand("market-holidays")}
        />
        <MenuBarExtra.Item title="Configure Command…" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
