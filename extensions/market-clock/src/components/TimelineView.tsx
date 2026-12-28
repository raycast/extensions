import { Action, ActionPanel, Detail, Form, Icon, Keyboard, environment, useNavigation } from "@raycast/api";
import { useMemo, useState } from "react";
import { useFavorites, useMarketData, useMinute, useNow, usePreferences } from "../lib/data";
import { openCommand } from "../lib/commands";
import { MarketEvent, marketOverview } from "../lib/events";
import { clockOrDay, dayAndClock, marketsById, toEntries } from "../lib/markets";
import { computeOverlap } from "../lib/overlap";
import { intervalsBetween } from "../lib/schedule";
import {
  HourFormat,
  formatClock,
  formatDuration,
  shiftCalendarDays,
  shortDay,
  systemTimeZone,
  weekdayShort,
  zoneAbbr,
} from "../lib/time";
import { parseTimeQuery } from "../lib/time-query";
import { GridRow, dayBounds, renderGrid, svgToMarkdownImage } from "../lib/timeline";
import { ExchangeDetail } from "./ExchangeDetail";

interface Props {
  /** Show this moment instead of now, such as a holiday. */
  at?: Date;
  marketIds?: string[];
}

const MINUTE = 60000;
const HOUR = 60 * MINUTE;

function shortcut(
  mac: Keyboard.KeyModifier[],
  win: Keyboard.KeyModifier[],
  key: Keyboard.KeyEquivalent,
): Keyboard.Shortcut {
  return { macOS: { modifiers: mac, key }, Windows: { modifiers: win, key } };
}

const SHORTCUTS = {
  laterHour: shortcut(["cmd"], ["ctrl"], "arrowRight"),
  earlierHour: shortcut(["cmd"], ["ctrl"], "arrowLeft"),
  laterQuarter: shortcut(["opt"], ["alt"], "arrowRight"),
  earlierQuarter: shortcut(["opt"], ["alt"], "arrowLeft"),
  nextDay: shortcut(["cmd"], ["ctrl"], "arrowDown"),
  previousDay: shortcut(["cmd"], ["ctrl"], "arrowUp"),
  now: shortcut(["cmd"], ["ctrl"], "n"),
  jump: shortcut(["cmd"], ["ctrl"], "d"),
  type: shortcut(["cmd"], ["ctrl"], "l"),
};

/** "LSE · 22:00 (1h 55m)", with the day when it isn't today. */
function eventText(event: MarketEvent, at: Date, hourFormat: HourFormat, timeZone: string): string {
  const when = clockOrDay(event.at, at, hourFormat, timeZone);
  return `${event.entry.market.shortName} · ${when} (${formatDuration(event.at.getTime() - at.getTime())})`;
}

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const countWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

export function TimelineView({ at: initialAt, marketIds }: Props) {
  const { markets, calendars, isLoading, revalidate } = useMarketData();
  const favorites = useFavorites();
  const { hourFormat } = usePreferences();
  const liveNow = useMinute(useNow());
  const localTimeZone = systemTimeZone();
  const [previewAt, setPreviewAt] = useState<Date | null>(initialAt ?? null);
  const at = previewAt ?? liveNow;
  const isPreview = previewAt !== null;

  const shift = (delta: number) => setPreviewAt((current) => new Date((current ?? new Date()).getTime() + delta));

  const shiftDay = (days: number) =>
    setPreviewAt((current) => shiftCalendarDays(current ?? liveNow, days, localTimeZone));

  const view = useMemo(() => {
    const { start, end } = dayBounds(at, localTimeZone);
    const entries = toEntries(marketsById(marketIds ?? favorites.ids, markets), calendars, at).map((entry) => ({
      ...entry,
      holiday:
        entry.status.kind === "closed" && entry.status.today.isHoliday ? entry.status.today.closedReason : undefined,
      intervals: intervalsBetween(entry.market, entry.calendar, start, end),
    }));

    const rows: GridRow[] = entries.map((e) => ({
      label: e.market.shortName,
      intervals: e.intervals,
      holiday: e.holiday,
    }));
    const svg = entries.length
      ? renderGrid({
          rows,
          now: at,
          localTimeZone,
          appearance: environment.appearance,
          hourFormat,
          axis: true,
          legend: true,
          preview: isPreview,
        })
      : "";

    const zone = zoneAbbr(at, localTimeZone);
    const onHoliday = entries.filter((e) => e.holiday);
    const holidayNames = [...new Set(onHoliday.map((e) => e.holiday))];

    let title = isPreview ? `Markets on ${shortDay(at, localTimeZone)}` : "Markets today";
    if (
      onHoliday.length > entries.length / 2 &&
      holidayNames.length === 1 &&
      onHoliday.every((e) => !e.intervals.length)
    ) {
      title = `${shortDay(at, localTimeZone)} · ${holidayNames[0]}`;
    }

    const lines = [`${shortDay(at, localTimeZone)} · ${formatClock(at, hourFormat, localTimeZone)} ${zone}.`];
    if (onHoliday.length) {
      const trading = entries.filter((e) => e.intervals.some((i) => i.kind === "regular"));
      lines.push(
        `${countWord(onHoliday.length)} of ${countWord(entries.length).toLowerCase()} exchanges ${onHoliday.length === 1 ? "is" : "are"} closed for a holiday at this time.`,
      );
      const regular = trading.length === 1 ? trading[0].intervals.filter((i) => i.kind === "regular") : [];
      if (regular.length === 1) {
        const from = new Date(Math.max(regular[0].start.getTime(), start.getTime()));
        const to = new Date(Math.min(regular[0].end.getTime(), end.getTime()));
        lines.push(
          `Only ${trading[0].market.city} trades today (${formatClock(from, hourFormat, localTimeZone)}–${formatClock(to, hourFormat, localTimeZone)} ${zone}).`,
        );
      }
    } else {
      lines.push("Sessions are shown in your local time.");
    }

    let overlap: string | undefined;
    if (entries.length >= 2) {
      const result = computeOverlap(
        entries.map((e) => e.intervals),
        start,
        end,
      );
      const windows = result.bestWindows
        .slice(0, 2)
        .map(
          (w) => `${formatClock(w.start, hourFormat, localTimeZone)}–${formatClock(w.end, hourFormat, localTimeZone)}`,
        )
        .join(", ");
      if (result.best >= 2) overlap = `${result.best} of ${result.total} · ${windows}`;
    }

    return {
      entries,
      onHoliday,
      overlap,
      ...marketOverview(entries),
      markdown: entries.length
        ? [`# ${title}`, lines.join(" "), svgToMarkdownImage(svg, "Market timeline")].join("\n\n")
        : "# Markets today\n\nNo favorite exchanges yet. Use Add to Favorites in Search Market Hours to see them here.",
    };
  }, [markets, calendars, marketIds, favorites.ids, at, isPreview, hourFormat, localTimeZone]);

  const { open } = view;

  return (
    <Detail
      isLoading={isLoading || favorites.isLoading}
      navigationTitle={isPreview ? `Previewing ${dayAndClock(at, hourFormat, localTimeZone)}` : "Market Timeline"}
      markdown={view.markdown}
      metadata={
        view.entries.length ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title={isPreview ? "Showing" : "Your time"}
              text={`${formatClock(at, hourFormat, localTimeZone)} ${zoneAbbr(at, localTimeZone)} · ${weekdayShort(at, localTimeZone)}`}
            />
            {view.nextClose && (
              <Detail.Metadata.Label
                title="Next close"
                text={eventText(view.nextClose, at, hourFormat, localTimeZone)}
              />
            )}
            {view.nextOpen && (
              <Detail.Metadata.Label title="Next open" text={eventText(view.nextOpen, at, hourFormat, localTimeZone)} />
            )}
            <Detail.Metadata.Separator />
            {view.onHoliday.map((e) =>
              e.status.nextRegularOpen ? (
                <Detail.Metadata.Label
                  key={e.market.id}
                  title={`${e.market.shortName} reopens`}
                  text={dayAndClock(e.status.nextRegularOpen, hourFormat, localTimeZone)}
                />
              ) : null,
            )}
            <Detail.Metadata.Label
              title="Open now"
              text={open.length ? open.map((e) => e.market.shortName).join(", ") : "None"}
            />
            {view.overlap && <Detail.Metadata.Label title="Best overlap" text={view.overlap} />}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {view.entries.length > 0 && (
            <ActionPanel.Submenu title="Show Exchange" icon={Icon.Building}>
              {view.entries.map((e) => (
                <Action.Push
                  key={e.market.id}
                  title={e.market.shortName}
                  icon={e.market.flag}
                  target={<ExchangeDetail marketId={e.market.id} />}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          <ActionPanel.Section title="Time Travel">
            <Action
              title="Later by 1 Hour"
              icon={Icon.ArrowRight}
              shortcut={SHORTCUTS.laterHour}
              onAction={() => shift(HOUR)}
            />
            <Action
              title="Earlier by 1 Hour"
              icon={Icon.ArrowLeft}
              shortcut={SHORTCUTS.earlierHour}
              onAction={() => shift(-HOUR)}
            />
            <Action
              title="Later by 15 Minutes"
              icon={Icon.ChevronRight}
              shortcut={SHORTCUTS.laterQuarter}
              onAction={() => shift(15 * MINUTE)}
            />
            <Action
              title="Earlier by 15 Minutes"
              icon={Icon.ChevronLeft}
              shortcut={SHORTCUTS.earlierQuarter}
              onAction={() => shift(-15 * MINUTE)}
            />
            <Action title="Next Day" icon={Icon.ArrowDown} shortcut={SHORTCUTS.nextDay} onAction={() => shiftDay(1)} />
            <Action
              title="Previous Day"
              icon={Icon.ArrowUp}
              shortcut={SHORTCUTS.previousDay}
              onAction={() => shiftDay(-1)}
            />
            <Action.Push
              title="Go to Time…"
              icon={Icon.TextCursor}
              shortcut={SHORTCUTS.type}
              target={<TypeTimeForm onPick={setPreviewAt} />}
            />
            <Action.Push
              title="Jump to Date…"
              icon={Icon.Calendar}
              shortcut={SHORTCUTS.jump}
              target={<JumpToDateForm initial={at} onPick={setPreviewAt} />}
            />
            {isPreview && (
              <Action
                title="Back to Now"
                icon={Icon.Clock}
                shortcut={SHORTCUTS.now}
                onAction={() => setPreviewAt(null)}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action title="Search Market Hours" icon={Icon.List} onAction={() => openCommand("market-clock")} />
            <Action title="Open Market Holidays" icon={Icon.Calendar} onAction={() => openCommand("market-holidays")} />
            <Action
              title="Refresh Market Data"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/** Type a time in words: 3pm, mon 9:30, dec 24, tomorrow 8am ET, +2h. */
function TypeTimeForm({ onPick }: { onPick: (date: Date) => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  return (
    <Form
      navigationTitle="Go to Time"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Show Timeline"
            icon={Icon.BarChart}
            onSubmit={(values: { query: string }) => {
              const parsed = parseTimeQuery(values.query, new Date(), systemTimeZone());
              if (!parsed.at) {
                setError("Enter a valid date and time, such as dec 24 3pm, tomorrow 8am ET or +2h");
                return;
              }
              onPick(parsed.at);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="query"
        title="Time"
        placeholder="3pm, mon 9:30, dec 24, tomorrow 8am ET, +2h"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text="Times without a timezone are in your own. Add one after the time: 9:30am et, 4pm jst, 8am uk." />
    </Form>
  );
}

function JumpToDateForm({ initial, onPick }: { initial: Date; onPick: (date: Date) => void }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Jump to Date"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Show Timeline"
            icon={Icon.BarChart}
            onSubmit={(values: { at: Date | null }) => {
              if (values.at) onPick(values.at);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.DatePicker id="at" title="Date and Time" type={Form.DatePicker.Type.DateTime} defaultValue={initial} />
      <Form.Description text="The timeline shows the whole day containing this time, in your timezone. Useful for checking holidays and early closes." />
    </Form>
  );
}
