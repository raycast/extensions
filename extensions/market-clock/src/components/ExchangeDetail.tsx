import { statusTag } from "../lib/colors";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, environment } from "@raycast/api";
import { useMemo } from "react";
import { cmd } from "../lib/commands";
import { copyStatus, statusSentence } from "../lib/copy";
import { useFavorites, useMarketData, useMinute, useNow, usePreferences } from "../lib/data";
import {
  closureSummary,
  dayAndClock,
  describeSessions,
  keyLabel,
  todayBarSvg,
  websiteLabel,
  websiteOf,
} from "../lib/markets";
import { getStatus } from "../lib/schedule";
import { clockWithZone, formatDuration, systemTimeZone, zoneAbbr } from "../lib/time";
import { relativeOffsetLabel, svgToMarkdownImage } from "../lib/timeline";
import { TimelineView } from "./TimelineView";

/** One exchange: what it's doing, today's sessions on a bar in the user's time, and its website. */
export function ExchangeDetail({ marketId }: { marketId: string }) {
  const { markets, calendars, isLoading } = useMarketData();
  const favorites = useFavorites();
  const { hourFormat } = usePreferences();
  const now = useMinute(useNow());
  const localTimeZone = systemTimeZone();

  const market = markets.find((m) => m.id === marketId);
  const calendar = market ? calendars[market.calendar] : undefined;
  // Memoised on the minute, so the markdown below isn't rebuilt on every tick.
  const status = useMemo(() => (market ? getStatus(market, calendar, now) : undefined), [market, calendar, now]);

  const markdown = useMemo(() => {
    if (!market || !status) return "";
    const svg = todayBarSvg(market, calendar, now, {
      localTimeZone,
      appearance: environment.appearance,
      hourFormat,
      legend: true,
    });
    return [
      `# ${market.shortName}`,
      `${statusSentence(status, now, market.timeZone)} ${describeSessions(market, zoneAbbr(now, market.timeZone))}`,
      `### Today's session · your time (${zoneAbbr(now, localTimeZone)})`,
      svgToMarkdownImage(svg, `${market.shortName} today`),
    ].join("\n\n");
  }, [market, calendar, status, now, hourFormat, localTimeZone]);

  if (!market || !status) return <Detail isLoading={isLoading} markdown={isLoading ? "" : "Market not found."} />;

  const tag = statusTag(status);
  const isFavorite = favorites.has(market.id);
  const { holidays, earlyClose, complete } = closureSummary(market, calendar, now);
  const next = status.nextEvent;
  const countdownTitle = status.isBreak ? "Resumes in" : next?.kind === "close" ? "Closes in" : "Opens in";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={market.shortName}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Local time" text={clockWithZone(now, hourFormat, market.timeZone)} />
          {next && (
            <Detail.Metadata.Label
              title={countdownTitle}
              text={`${formatDuration(next.at.getTime() - now.getTime())} · ${dayAndClock(next.at, hourFormat, localTimeZone)}`}
            />
          )}
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item text={tag.value} color={tag.color} />
            {status.kind === "regular" && <Detail.Metadata.TagList.Item text="Regular hours" color={Color.Blue} />}
            {status.today.earlyClose && (
              <Detail.Metadata.TagList.Item
                text={`Early close ${status.today.earlyClose.close} ${zoneAbbr(now, market.timeZone)}`}
                color={Color.Yellow}
              />
            )}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="Time difference"
            text={relativeOffsetLabel(now, market.timeZone, localTimeZone)}
          />
          <Detail.Metadata.Separator />
          {holidays.map((h) => (
            <Detail.Metadata.Label key={h.date} title={h.name} text={keyLabel(h.date)} />
          ))}
          {earlyClose && (
            <Detail.Metadata.Label
              title={`Early close · ${earlyClose.name}`}
              text={dayAndClock(earlyClose.at, hourFormat, localTimeZone)}
            />
          )}
          {!complete && <Detail.Metadata.Label title="Holiday data" text="Partial" />}
          {(holidays.length > 0 || earlyClose || !complete) && <Detail.Metadata.Separator />}
          <Detail.Metadata.Link title="Website" text={websiteLabel(market)} target={websiteOf(market)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel title={market.shortName}>
          <Action.OpenInBrowser url={websiteOf(market)} />
          <Action.Push
            title="Show Market Timeline"
            icon={Icon.BarChart}
            shortcut={cmd("t")}
            target={<TimelineView />}
          />
          <Action
            title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
            icon={isFavorite ? Icon.StarDisabled : Icon.Star}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() => favorites.toggle(market.id)}
          />
          <Action.CopyToClipboard
            title="Copy Status"
            content={copyStatus(market.shortName, status, now)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel>
      }
    />
  );
}
