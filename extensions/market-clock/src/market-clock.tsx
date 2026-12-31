import { statusTag } from "./lib/colors";
import { Action, ActionPanel, Color, Icon, Keyboard, List, environment, openExtensionPreferences } from "@raycast/api";
import { useMemo, useState } from "react";
import { ExchangeDetail } from "./components/ExchangeDetail";
import { TimelineView } from "./components/TimelineView";
import { cmd } from "./lib/commands";
import { copyStatus, shortCountdown } from "./lib/copy";
import { useFavorites, useMarketData, useMinute, useNow, usePreferences } from "./lib/data";
import {
  MarketEntry,
  REGIONS,
  Region,
  closureSummary,
  dayAndClock,
  isExtended,
  isOpen,
  keyLabel,
  regionOf,
  toEntries,
  todayBarSvg,
  websiteLabel,
  websiteOf,
} from "./lib/markets";
import { StatusKind, intervalsBetween } from "./lib/schedule";
import { HourFormat, clockWithZone, formatClock, systemTimeZone, zoneAbbr } from "./lib/time";
import { dayBounds, svgToMarkdownImage } from "./lib/timeline";

type RegionFilter = "all" | "favorites" | Region;

const FAVORITE_ACCESSORY: List.Item.Accessory = {
  icon: { source: Icon.Star, tintColor: Color.Yellow },
  tooltip: "Favorite",
};

export default function Command() {
  const { markets, calendars, isLoading, revalidate } = useMarketData();
  const favorites = useFavorites();
  const { hourFormat } = usePreferences();
  const now = useMinute(useNow());
  const [showDetail, setShowDetail] = useState(false);
  const [region, setRegion] = useState<RegionFilter>("all");

  const entries = useMemo(() => {
    const matches = (id: string, r: Region) =>
      region === "all" || (region === "favorites" ? favorites.has(id) : r === region);
    // Favorite markets first, each group in its usual order.
    const ordered = [
      ...markets.filter((market) => favorites.has(market.id)),
      ...markets.filter((market) => !favorites.has(market.id)),
    ].filter((market) => matches(market.id, regionOf(market)));
    return toEntries(ordered, calendars, now);
  }, [markets, calendars, favorites.ids, now, region]);

  const groups: { title: string; items: MarketEntry[] }[] = [
    { title: "Open Now", items: entries.filter((e) => isOpen(e.status)) },
    { title: "Extended Hours", items: entries.filter((e) => isExtended(e.status)) },
    { title: "Closed", items: entries.filter((e) => e.status.kind === "closed") },
  ];

  return (
    <List
      isLoading={isLoading || favorites.isLoading}
      isShowingDetail={showDetail && entries.length > 0}
      filtering={{ keepSectionOrder: true }}
      searchBarPlaceholder="Search exchanges…"
      searchBarAccessory={
        <List.Dropdown tooltip="Region" storeValue onChange={(value) => setRegion(value as RegionFilter)}>
          <List.Dropdown.Item title="All Regions" value="all" icon={Icon.Globe} />
          <List.Dropdown.Item title="Favorites" value="favorites" icon={Icon.Star} />
          <List.Dropdown.Section>
            {REGIONS.map((r) => (
              <List.Dropdown.Item key={r.value} title={r.title} value={r.value} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={region === "favorites" ? "No favorite exchanges" : "No exchanges match"}
        description={
          region === "favorites" ? "Choose All Regions and use Add to Favorites to add markets here." : undefined
        }
      />
      {groups.map((group) => (
        <List.Section
          key={group.title}
          title={group.title}
          subtitle={group.items.length ? String(group.items.length) : ""}
        >
          {group.items.map((entry) => (
            <MarketItem
              key={entry.market.id}
              entry={entry}
              now={now}
              hourFormat={hourFormat}
              showDetail={showDetail}
              isFavorite={favorites.has(entry.market.id)}
              onToggleDetail={() => setShowDetail((value) => !value)}
              onToggleFavorite={() => favorites.toggle(entry.market.id)}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

interface ItemProps {
  entry: MarketEntry;
  now: Date;
  hourFormat: HourFormat;
  showDetail: boolean;
  isFavorite: boolean;
  onToggleDetail: () => void;
  onToggleFavorite: () => void;
  onRefresh: () => void;
}

function MarketItem({
  entry,
  now,
  hourFormat,
  showDetail,
  isFavorite,
  onToggleDetail,
  onToggleFavorite,
  onRefresh,
}: ItemProps) {
  const { market, status } = entry;
  const countdown = shortCountdown(status, now);
  const favorite = isFavorite ? [FAVORITE_ACCESSORY] : [];

  return (
    <List.Item
      id={market.id}
      icon={{ value: market.flag, tooltip: market.country }}
      title={market.shortName}
      subtitle={market.city}
      keywords={[market.name, market.city, market.country, market.id]}
      accessories={
        showDetail
          ? favorite
          : [
              ...favorite,
              { tag: statusTag(status), tooltip: status.label },
              ...(countdown ? [{ icon: Icon.Hourglass, text: countdown }] : []),
              { text: clockWithZone(now, hourFormat, market.timeZone), tooltip: `Time in ${market.city}` },
            ]
      }
      // Built only while the pane is shown: each one renders an SVG.
      detail={showDetail ? <MarketItemDetail entry={entry} now={now} hourFormat={hourFormat} /> : undefined}
      actions={
        <ActionPanel title={market.shortName}>
          <ActionPanel.Section>
            <Action
              title={showDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              onAction={onToggleDetail}
            />
            <Action.OpenInBrowser url={websiteOf(market)} />
            <Action.Push
              title="Show Day Timeline"
              icon={Icon.Calendar}
              shortcut={cmd("d")}
              target={<ExchangeDetail marketId={market.id} />}
            />
            <Action.Push
              title="Show Market Timeline"
              icon={Icon.BarChart}
              shortcut={cmd("t")}
              target={<TimelineView />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Exchange">
            <Action
              title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
              icon={isFavorite ? Icon.StarDisabled : Icon.Star}
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={onToggleFavorite}
            />
            <Action.CopyToClipboard
              title="Copy Status"
              content={copyStatus(market.shortName, status, now)}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh Market Data"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
            <Action title="Open Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

const SESSION_DOTS: Record<StatusKind, string> = {
  overnight: "🟣",
  pre: "🟠",
  regular: "🟢",
  post: "🔵",
  closed: "⚫️",
};

function MarketItemDetail({ entry, now, hourFormat }: { entry: MarketEntry; now: Date; hourFormat: HourFormat }) {
  const { market, calendar, status } = entry;
  const localTimeZone = systemTimeZone();
  const tag = statusTag(status);

  // Long content goes in the markdown, which fills the pane and scrolls; metadata stays short.
  const markdown = useMemo(() => {
    const clock = (date: Date) => formatClock(date, hourFormat, localTimeZone);
    const { start, end } = dayBounds(now, localTimeZone);
    const sessions = intervalsBetween(market, calendar, start, end);
    const { holidays, earlyClose, complete } = closureSummary(market, calendar, now);
    const bar = todayBarSvg(market, calendar, now, {
      localTimeZone,
      appearance: environment.appearance,
      hourFormat,
      width: 480,
    });

    const lines = [
      `## ${market.name}`,
      svgToMarkdownImage(bar, `${market.shortName} today`),
      `#### Today, your time (${zoneAbbr(now, localTimeZone)})`,
    ];
    if (sessions.length === 0) {
      lines.push(status.today.closedReason ? `No trading today · ${status.today.closedReason}` : "No trading today");
    } else {
      lines.push(
        [
          "| Session | Time |",
          "| --- | --- |",
          ...sessions.map(
            (session) =>
              `| ${SESSION_DOTS[session.kind]} ${session.label} | ${clock(session.start)} – ${clock(session.end)} |`,
          ),
        ].join("\n"),
      );
    }
    if (holidays.length || earlyClose) {
      lines.push(
        "#### Upcoming closures",
        [
          ...holidays.map((h) => `- **${keyLabel(h.date)}** · ${h.name}`),
          ...(earlyClose
            ? [`- **${dayAndClock(earlyClose.at, hourFormat, localTimeZone)}** · Early close · ${earlyClose.name}`]
            : []),
        ].join("\n"),
      );
    }
    if (!complete) lines.push("_Holiday data is partial. Some upcoming closures may be missing._");
    return lines.join("\n\n");
  }, [market, calendar, status, now, hourFormat, localTimeZone]);

  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Local time" text={clockWithZone(now, hourFormat, market.timeZone)} />
          {status.nextEvent && (
            <List.Item.Detail.Metadata.Label
              title={status.nextEvent.kind === "close" ? "Closes" : "Next open"}
              text={dayAndClock(status.nextEvent.at, hourFormat, localTimeZone)}
            />
          )}
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item text={tag.value} color={tag.color} />
            {status.today.earlyClose && (
              <List.Item.Detail.Metadata.TagList.Item
                text={`Early close ${status.today.earlyClose.close} ${zoneAbbr(now, market.timeZone)}`}
                color={Color.Yellow}
              />
            )}
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Link title="Website" text={websiteLabel(market)} target={websiteOf(market)} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
