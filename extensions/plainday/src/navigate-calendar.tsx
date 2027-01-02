import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  Color,
  confirmAlert,
  Detail,
  environment,
  Icon,
  Image,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import * as chrono from "chrono-node";
import { existsSync } from "fs";
import { useEffect, useMemo, useRef, useState } from "react";
import { fileURLToPath, pathToFileURL } from "url";
import {
  addDays,
  addMonthsClamped,
  Attendee,
  CalEvent,
  calendarAppUrl,
  dayDots,
  dayKey,
  dayLoad,
  type DayLoad,
  allDayMarker,
  displayColor,
  eventsByDay,
  firstOfMonth,
  formatRange,
  formatTime,
  isDeclined,
  isVisibleColor,
  listEvents,
  mdEscape,
  meetingLink,
  monthGrid,
  MonthRender,
  parseDayKey,
  RenderCell,
  renderMonthImages,
  sameDay,
  transparentIcon,
  watchCalendars,
  weekNumber,
} from "./events";
import { showDayInCalendar } from "./calendar-app";
import { CalendarSet, CalendarSetForm, deleteCalendarSet, loadCalendarSets } from "./calendar-sets";
import { GRID_WEEKS, gridSize } from "./detail-layout";
import { createdLogMessage } from "./log-script";
import { DRAW_FAILED_MARKDOWN, drawFailed, drawKey, drawMonths, type GridSpec } from "./month-draw";
import { openLogNote, openPeriodicNote, PeriodicKind, vaultIsSet } from "./obsidian";
import { QuickCreate } from "./quick-create";
import { idsForArg, SCOPE_KEY, scopeIsValid, scopeToArg } from "./scope";
import { scopeItemTitle } from "./scope-dropdown";
import { ellipsize, formatDate } from "./text";
import { VaultFolderError } from "./vault-folder.ts";
import {
  aimFor,
  applyDelay,
  changeQuery,
  dayAfterSearch,
  IDLE_GUARD,
  listSelection,
  pickDay,
  queryOf,
  readSelection,
  rowId,
  type ShownList,
} from "./search-selection";
import { CalendarItem } from "./types";
import { CALENDAR_PRIVACY_URL, CalendarAccessError, HelperMissingError, listCalendars } from "./utils";

const MAX_EVENTS_IN_OVERVIEW = 12;
/** Grid entries remembered across launches (scope × appearance × month). */
const MAX_SAVED_GRIDS = 12;

const SHORTCUTS = {
  today: { modifiers: ["cmd"], key: "t" },
  // Not ⌥↑/⌥↓: Raycast reserves those for page up/down in every list (⌘↑/⌘↓ jump sections),
  // so an action bound to them never fires and the list scrolls a page instead.
  prevWeek: { modifiers: ["shift"], key: "arrowUp" },
  nextWeek: { modifiers: ["shift"], key: "arrowDown" },
  prevDay: { modifiers: ["shift"], key: "arrowLeft" },
  nextDay: { modifiers: ["shift"], key: "arrowRight" },
  prevMonth: { modifiers: ["opt"], key: "arrowLeft" },
  nextMonth: { modifiers: ["opt"], key: "arrowRight" },
  showDay: Keyboard.Shortcut.Common.Open,
  fullDetails: { modifiers: ["cmd"], key: "i" },
  refresh: Keyboard.Shortcut.Common.Refresh,
  newEvent: Keyboard.Shortcut.Common.New,
  newSet: { modifiers: ["cmd", "shift"], key: "n" },
  editSet: Keyboard.Shortcut.Common.Edit,
  deleteSet: Keyboard.Shortcut.Common.Remove,
  goToDate: { modifiers: ["cmd"], key: "g" },
  logNote: { modifiers: ["cmd", "shift"], key: "l" },
  dailyNote: { modifiers: ["cmd", "shift"], key: "d" },
  weeklyNote: { modifiers: ["cmd", "shift"], key: "w" },
  monthlyNote: { modifiers: ["cmd", "shift"], key: "m" },
} satisfies Record<string, Keyboard.Shortcut>;

/* ------------------------------------------------------------------ *
 * Data
 * ------------------------------------------------------------------ */

/** Month keys (first-of-month day keys) for the month of `monthKey` and its two neighbours. */
function windowMonths(monthKey: string): [string, string, string] {
  const m = parseDayKey(monthKey);
  const k = (n: number) => dayKey(new Date(m.getFullYear(), m.getMonth() + n, 1));
  return [k(-1), k(0), k(1)];
}

/**
 * Every day from the first grid day of the previous month to the last grid day of the next.
 */
function windowDays(monthKey: string): Date[] {
  const [prev, , next] = windowMonths(monthKey);
  const start = monthGrid(parseDayKey(prev))[0];
  const nextGrid = monthGrid(parseDayKey(next), GRID_WEEKS);
  const end = nextGrid[nextGrid.length - 1];
  const out: Date[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * One EventKit query for the three-month window around `monthKey`. That covers the list, the
 * current grid and both neighbouring grids, so moving into the next month needs nothing new.
 */
async function loadWindow(monthKey: string, scopeArg: string) {
  // Whole six-week grids, so the next month's grid has its padding week's events too.
  const days = windowDays(monthKey);
  const events = await listEvents(days[0], addDays(days[days.length - 1], 1), idsForArg(scopeArg));
  return { monthKey, scopeArg, from: dayKey(days[0]), to: dayKey(days[days.length - 1]), events };
}

/**
 * 12 months back through 12 months ahead of `anchorKey` (the month selected when the search
 * started), so moving to another year first lets you search around that year.
 */
async function loadSearchRange(anchorKey: string, scopeArg: string) {
  const anchor = parseDayKey(anchorKey);
  const from = new Date(anchor.getFullYear() - 1, anchor.getMonth(), 1);
  const to = new Date(anchor.getFullYear() + 1, anchor.getMonth() + 1, 1);
  const events = await listEvents(from, to, idsForArg(scopeArg));
  return { anchorKey, scopeArg, from: dayKey(from), to: dayKey(addDays(to, -1)), events };
}

function eventMatches(e: CalEvent, words: string[]): boolean {
  const hay = `${e.title} ${e.calendarTitle} ${e.location}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

function renderAll(specs: GridSpec[], scopeArg: string, dark: boolean) {
  return drawMonths(specs, scopeArg, dark, renderMonthImages);
}

/** Position of `d` in its own month's grid image, which starts on the Sunday on or before the 1st. */
function gridIndex(d: Date): number {
  return firstOfMonth(d).getDay() + d.getDate() - 1;
}

// The tag argument keeps these out of each other's useCachedPromise cache slot (keyed on args).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function loadCalendarList(_tag: "calendars"): Promise<CalendarItem[]> {
  return listCalendars();
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
async function loadSetList(_tag: "sets"): Promise<CalendarSet[]> {
  return loadCalendarSets();
}

/** Everything the month view and its grid image derive from one month's events. */
function buildMonth(monthKey: string, events: CalEvent[], todayKey: string) {
  const month = parseDayKey(monthKey);
  const days = monthGrid(month, GRID_WEEKS);
  const byDay = eventsByDay(events, days);
  const cells: RenderCell[] = days.map((d) => ({
    day: d.getDate(),
    inMonth: d.getMonth() === month.getMonth(),
    today: dayKey(d) === todayKey,
    dots: dayDots(byDay.get(dayKey(d)) ?? []),
  }));
  const weekNumbers = Array.from({ length: days.length / 7 }, (_, w) => weekNumber(days[w * 7]));
  return { days, byDay, cells, weekNumbers };
}

function dotTint(hex: string | undefined): string | Color {
  const dark = environment.appearance === "dark";
  if (!hex) return Color.SecondaryText;
  const shown = displayColor(hex, dark);
  return isVisibleColor(shown, dark) ? shown : Color.SecondaryText;
}

/** A calendar's dot: filled in its color, or a hollow ring (as in the grid) when that color would vanish. */
function calendarDot(hex: string | undefined): Image.ImageLike {
  const tint = dotTint(hex);
  return { source: tint === Color.SecondaryText ? Icon.Circle : Icon.CircleFilled, tintColor: tint };
}

/** An event's icon in lists and menus: its calendar's dot, or a camera in the calendar's color for a meeting. */
function eventIcon(e: CalEvent): Image.ImageLike {
  return meetingLink(e) ? { source: Icon.Video, tintColor: dotTint(e.calendarColor) } : calendarDot(e.calendarColor);
}

const DATE_SUGGESTIONS = ["Today", "Tomorrow", "Next Monday", "In 1 week", "In 2 weeks", "In 1 month", "In 3 months"];

function parseDay(text: string, ref: Date): Date | undefined {
  const d = chrono.parseDate(text, ref, { forwardDate: true });
  return d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : undefined;
}

/** Type a date (“in 2 weeks”, “oct 10”, “12/3”) into the search bar, which always has focus. */
function GoToDate({ onPick }: { onPick: (d: Date) => void }) {
  const { pop } = useNavigation();
  const [text, setText] = useState("");
  const now = new Date();
  const parsed = text.trim() ? parseDay(text, now) : undefined;
  const rows: { label: string; date: Date }[] = text.trim()
    ? parsed
      ? [{ label: text.trim(), date: parsed }]
      : []
    : DATE_SUGGESTIONS.map((label) => ({ label, date: parseDay(label, now) as Date })).filter((r) => r.date);
  const fmt = (d: Date) =>
    d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const rel = (d: Date) => {
    const days = Math.round(
      (d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000,
    );
    if (days === 0) return "today";
    return days > 0 ? `in ${days} day${days === 1 ? "" : "s"}` : `${-days} day${days === -1 ? "" : "s"} ago`;
  };
  return (
    <List
      navigationTitle="Go to Date"
      searchBarPlaceholder="in 2 weeks, oct 10, next fri, 12/3…"
      filtering={false}
      onSearchTextChange={setText}
    >
      <List.EmptyView
        icon={Icon.Calendar}
        title="Not a date I recognize"
        description="Try “oct 10”, “next fri”, “in 3 weeks”"
      />
      {rows.map((r) => (
        <List.Item
          key={r.label}
          icon={Icon.Calendar}
          title={fmt(r.date)}
          subtitle={text.trim() ? undefined : r.label}
          accessories={[{ text: rel(r.date) }]}
          actions={
            <ActionPanel>
              <Action
                title="Go to Date"
                icon={Icon.ArrowRight}
                onAction={() => {
                  onPick(r.date);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

/** Booked time at which a day's summary turns amber, then red. */
const BUSY_MINUTES = 4 * 60;
const HEAVY_MINUTES = 6 * 60;

/** Right side of a day row: “4 · 5h30” (timed events · booked time), colored by how full the day is. */
function loadAccessory(load: DayLoad): List.Item.Accessory[] | undefined {
  if (!load.count) return undefined;
  const color = load.minutes >= HEAVY_MINUTES ? Color.Red : load.minutes >= BUSY_MINUTES ? Color.Orange : undefined;
  const booked = shortDuration(load.minutes * 60000);
  return [
    {
      text: { value: `${load.count} · ${booked}`, color },
      tooltip: `${load.count} event${load.count === 1 ? "" : "s"}, ${booked} booked`,
    },
  ];
}

/** A search result's text: the first matching event's title, and how many more match that day. */
function matchTitle(matches: CalEvent[]): string {
  const title = matches[0].title || "(No title)";
  return matches.length > 1 ? `${title} +${matches.length - 1}` : title;
}

/** Calendar names longer than this end in "…" in search results, so a long one can't crowd out the title. */
const CALENDAR_NAME_MAX = 22;

/** A search result's calendar: the first match's dot and calendar name, in full as the tooltip. */
function matchCalendar(e: CalEvent): List.Item.Accessory {
  const name = e.calendarTitle || "Calendar";
  return { icon: calendarDot(e.calendarColor), text: ellipsize(name, CALENDAR_NAME_MAX), tooltip: name };
}

/**
 * A list row's time (search results, a day's event list): the start only, or formatRange's wording for
 * all-day and multi-day events. Rows are narrow, so an end time would push the start off screen.
 */
function rowTime(e: CalEvent, day: Date): string {
  const start = new Date(e.start);
  return e.allDay || !sameDay(start, new Date(e.end)) ? formatRange(e, day) : formatTime(start);
}

/* ------------------------------------------------------------------ *
 * Markdown
 * ------------------------------------------------------------------ */

function gridImage(render: MonthRender, index: number): string {
  return `![](${render.urls[index]}?raycast-width=${render.width}&raycast-height=${render.height})`;
}

/** A blank the size of the grid, holding its space until the grid is drawn. */
function gridPlaceholder(): string {
  const { width, height } = gridSize();
  return `![](${pathToFileURL(transparentIcon()).href}?raycast-width=${width}&raycast-height=${height})`;
}

/**
 * Compact duration: "45m" under an hour, else hours, "h", two-digit minutes — "1h37", "2h00".
 */
function shortDuration(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, "0")}`;
}

/** An event row's time in the detail pane: start and duration, or formatRange's wording for all-day and multi-day events. */
function plainTime(e: CalEvent, day: Date): string {
  const s = new Date(e.start);
  const en = new Date(e.end);
  if (e.allDay || !sameDay(s, en)) return formatRange(e, day);
  return `${formatTime(s)} · ${shortDuration(en.getTime() - s.getTime())}`;
}

/**
 * Metadata rows can't truncate: a long title pushes the right-hand time off the panel. Cap the
 * title (meeting icon included) at a length that leaves room for "12:00 PM · 1h00" and the dot.
 */
const METADATA_TITLE_MAX = 49;

function metadataTitle(e: CalEvent): string {
  return ellipsize(`${isDeclined(e) ? "(Declined) " : ""}${e.title || "(No title)"}`, METADATA_TITLE_MAX);
}

/**
 * The day's events as metadata rows, which Raycast aligns in columns itself. Every day has them, even
 * one with no events, so the grid above keeps one size and place as you move between days.
 */
function DayMetadata({ day, events }: { day: Date; events: CalEvent[] }) {
  const shown = events.slice(0, MAX_EVENTS_IN_OVERVIEW);
  // Metadata has no heading of its own, so the date is its first row. (Raycast 2.5.2 draws no Metadata.Separator,
  // so nothing sets it off beyond the row shading.)
  const date = formatDate(day, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
  return (
    <List.Item.Detail.Metadata>
      <List.Item.Detail.Metadata.Label title={date} />
      {events.length === 0 && <List.Item.Detail.Metadata.Label title="No events" />}
      {shown.map((e, i) => (
        <List.Item.Detail.Metadata.Label
          key={`${e.id}-${e.start}-${i}`}
          // Raycast right-aligns a label's text and left-aligns its title, so the event title goes
          // in the title slot to line up on the left; time + calendar dot sit on the right.
          title={metadataTitle(e)}
          // Meetings get Raycast's camera icon tinted with the calendar color, as in the event list.
          icon={eventIcon(e)}
          text={{ value: plainTime(e, day), color: isDeclined(e) ? Color.SecondaryText : Color.PrimaryText }}
        />
      ))}
      {events.length > MAX_EVENTS_IN_OVERVIEW && (
        <List.Item.Detail.Metadata.Label title={`+${events.length - MAX_EVENTS_IN_OVERVIEW} more — press ⏎`} />
      )}
    </List.Item.Detail.Metadata>
  );
}

/** What a day's row shows, apart from its grid. */
interface DayText {
  title: string;
  load: DayLoad;
  hasAllDay: boolean;
  /** Events with a meeting link, declined ones left out, in the day's order. */
  meetings: CalEvent[];
}

function dayText(d: Date, events: CalEvent[]): DayText {
  const live = events.filter((e) => !isDeclined(e));
  return {
    title: `${formatDate(d, { month: "numeric", day: "numeric" })} ${formatDate(d, { weekday: "short" })}`,
    load: dayLoad(d, events),
    hasAllDay: live.some((e) => e.allDay),
    meetings: live.filter((e) => meetingLink(e)),
  };
}

const RSVP_GROUPS: [string, string][] = [
  ["accepted", "✅ Accepted"],
  ["tentative", "❔ Maybe"],
  ["pending", "⏳ No reply yet"],
  ["declined", "❌ Declined"],
];

function attendeeLines(attendees: Attendee[]): string[] {
  const others = attendees.filter((a) => !a.isMe);
  if (others.length === 0) return [];
  const name = (a: Attendee) => mdEscape(a.name || a.email || "Unknown");
  const lines = [`**Attendees (${others.length})**`, ""];
  const known = new Set(RSVP_GROUPS.map(([s]) => s));
  const groups: [string, Attendee[]][] = [
    ...RSVP_GROUPS.map(([s, label]) => [label, others.filter((a) => a.status === s)] as [string, Attendee[]]),
    ["Other", others.filter((a) => !known.has(a.status))],
  ];
  for (const [label, people] of groups) {
    if (people.length === 0) continue;
    const shown = people.slice(0, 15).map(name);
    if (people.length > 15) shown.push(`+${people.length - 15} more`);
    lines.push(`- ${label}: ${shown.join(", ")}`);
  }
  return [...lines, ""];
}

function eventDetail(e: CalEvent, day: Date): string {
  const parts: string[] = [`## ${mdEscape(e.title || "(No title)")}`, ""];
  const date = day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  parts.push(`**${date} · ${formatRange(e, day)}**`, "");

  const tags = [`_${mdEscape(e.calendarTitle)}_`];
  if (e.recurring) tags.push("Recurring");
  if (e.status === "canceled") tags.push("**Canceled**");
  if (e.myStatus) tags.push(`You: ${e.myStatus}`);
  parts.push(tags.join(" · "), "");

  const link = meetingLink(e);
  if (link) parts.push(`📹 [Join meeting](${link})`, "");
  if (e.location && e.location !== link) parts.push(`📍 ${mdEscape(e.location)}`, "");
  if (e.organizer) parts.push(`**Organizer:** ${mdEscape(e.organizer)}`, "");
  parts.push(...attendeeLines(e.attendees));

  if (e.notes) {
    // Google-synced descriptions arrive as HTML; flatten tags rather than render them.
    const notes = e.notes
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .trim()
      .slice(0, 4000);
    if (notes) parts.push("---", "", mdEscape(notes));
  }
  return parts.join("\n");
}

/* ------------------------------------------------------------------ *
 * Day view: one row per event, full detail on the right
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * Obsidian
 * ------------------------------------------------------------------ */

/** When the Vault setting's folder isn't a vault, says so and opens the settings, as the timer does */
async function openedVaultSetting(err: unknown, toast: Toast): Promise<boolean> {
  if (!(err instanceof VaultFolderError)) return false;
  await toast.hide();
  await openExtensionPreferences();
  await showHUD(`⚠ ${err.message}`);
  return true;
}

async function runLogNote(e: CalEvent, day: Date) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Opening log note…" });
  try {
    const r = await openLogNote(e, dayKey(day));
    if (r.status === "opened") {
      await closeMainWindow();
      return;
    }
    await closeMainWindow();
    await showHUD(createdLogMessage(r));
  } catch (err) {
    if (await openedVaultSetting(err, toast)) return;
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't open the log note";
    toast.message = (err as Error).message;
  }
}

async function runPeriodicNote(kind: PeriodicKind, day: Date) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${kind} note…` });
  try {
    await openPeriodicNote(kind, dayKey(day));
    await closeMainWindow();
  } catch (err) {
    if (await openedVaultSetting(err, toast)) return;
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't open the ${kind} note`;
    toast.message = (err as Error).message;
  }
}

function PeriodicNoteActions({ day, events }: { day: Date; events: CalEvent[] }) {
  if (!vaultIsSet()) return null;
  const logEvents = events.filter((e) => !isDeclined(e));
  return (
    <ActionPanel.Section title="Obsidian">
      <Action
        title="Open Daily Note"
        icon={Icon.Document}
        shortcut={SHORTCUTS.dailyNote}
        onAction={() => runPeriodicNote("daily", day)}
      />
      <Action
        title="Open Weekly Note"
        icon={Icon.Document}
        shortcut={SHORTCUTS.weeklyNote}
        onAction={() => runPeriodicNote("weekly", day)}
      />
      <Action
        title="Open Monthly Note"
        icon={Icon.Document}
        shortcut={SHORTCUTS.monthlyNote}
        onAction={() => runPeriodicNote("monthly", day)}
      />
      {logEvents.length > 0 && (
        <ActionPanel.Submenu title="Open Log Note…" icon={Icon.Pencil} shortcut={SHORTCUTS.logNote}>
          {logEvents.map((e, i) => (
            <Action
              key={`${e.id}-${e.start}-${i}`}
              title={`${formatRange(e, day)} · ${e.title || "(No title)"}`}
              icon={eventIcon(e)}
              onAction={() => runLogNote(e, day)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
    </ActionPanel.Section>
  );
}

function EventActions({ e, day, inFullDetail }: { e: CalEvent; day: Date; inFullDetail?: boolean }) {
  const link = meetingLink(e);
  const details = `${e.title}\n${formatRange(e, day)}, ${day.toLocaleDateString()}${e.location ? `\n${e.location}` : ""}${link ? `\n${link}` : ""}`;
  return (
    <ActionPanel>
      {link && <Action.OpenInBrowser title="Join Meeting" icon={Icon.Video} url={link} />}
      <Action title="Open in Calendar" icon={Icon.Calendar} onAction={() => open(calendarAppUrl(e))} />
      {vaultIsSet() && (
        <Action
          title="Open Log Note"
          icon={Icon.Pencil}
          shortcut={SHORTCUTS.logNote}
          onAction={() => runLogNote(e, day)}
        />
      )}
      {!inFullDetail && (
        <Action.Push
          title="Show Full Details"
          icon={Icon.Eye}
          shortcut={SHORTCUTS.fullDetails}
          target={
            <Detail
              navigationTitle="Event Details"
              markdown={eventDetail(e, day)}
              actions={<EventActions e={e} day={day} inFullDetail />}
            />
          }
        />
      )}
      <Action
        title="Show Day in Calendar"
        icon={Icon.AppWindow}
        shortcut={SHORTCUTS.showDay}
        onAction={() => showDayInCalendar(day)}
      />
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Event Details"
          icon={Icon.Clipboard}
          content={details}
          shortcut={{ modifiers: ["cmd", "opt", "shift"], key: "c" }}
        />
        <Action.CopyToClipboard
          title="Copy Event Title"
          icon={Icon.Clipboard}
          content={e.title}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
        {link && (
          <Action.CopyToClipboard
            title="Copy Meeting Link"
            content={link}
            icon={Icon.Link}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function DayEvents({ day, events }: { day: Date; events: CalEvent[] }) {
  const title = day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return (
    <List navigationTitle={title} isShowingDetail={events.length > 0} searchBarPlaceholder="Filter events…">
      <List.EmptyView icon={Icon.Calendar} title="No events" description={title} />
      {events.map((e, i) => (
        <List.Item
          key={`${e.id}-${e.start}-${i}`}
          title={e.title || "(No title)"}
          // As an accessory the time lines up at the right edge; as a keyword, Filter events still finds it
          accessories={[{ text: rowTime(e, day) }]}
          keywords={[e.calendarTitle, rowTime(e, day)]}
          icon={eventIcon(e)}
          detail={<List.Item.Detail markdown={eventDetail(e, day)} />}
          actions={<EventActions e={e} day={day} />}
        />
      ))}
    </List>
  );
}

/* ------------------------------------------------------------------ *
 * Month view: one row per day, grid image + the day's events on the right
 * ------------------------------------------------------------------ */

export default function NavigateCalendar() {
  const today = new Date();
  const dark = environment.appearance === "dark";
  const [selectedKey, setSelectedKey] = useState(() => dayKey(today));
  const [storedScope, setScope] = useCachedState<string>(SCOPE_KEY, "all");

  const { data: calendars, revalidate: reloadCalendars } = useCachedPromise(loadCalendarList, ["calendars"], {
    onError: () => undefined,
  });
  const { data: sets, revalidate: reloadSets } = useCachedPromise(loadSetList, ["sets"], {
    onError: () => undefined,
  });

  // A scope pointing at a deleted set or vanished calendar falls back to All Calendars.
  const scope = scopeIsValid(storedScope, sets, calendars) ? storedScope : "all";
  const scopeArg = scopeToArg(scope, sets);
  const currentSet = scope.startsWith("set:") ? sets?.find((s) => `set:${s.id}` === scope) : undefined;

  // The grid always shows the selected day's month; the list spans that month and its neighbours,
  // so arrowing past the end of a month just keeps going and the grid follows.
  const selected = parseDayKey(selectedKey);
  const month = firstOfMonth(selected);
  const monthKey = dayKey(month);
  const todayKey = dayKey(today);
  // While searching, the three-month window stays where it was: moving it as results get
  // selected is what made the old filter wander through time on its own.
  // The search bar shows `searchText` as typed; the list shows results for `appliedText`, which
  // follows it at most every RESULTS_INTERVAL_MS (see applyDelay).
  const [searchText, setSearchText] = useState("");
  const [appliedText, setAppliedText] = useState("");
  const [frozenWindow, setFrozenWindow] = useState<string | null>(null);
  const query = queryOf(appliedText);
  const words = query ? query.split(" ") : [];
  const searching = query !== "";
  const windowKey = searching ? (frozenWindow ?? monthKey) : monthKey;
  const listDays = useMemo(() => windowDays(windowKey), [windowKey]);

  // Refs, not state: Raycast's selection reports for a text change can reach the handler from the
  // render before it, which still thinks the old list is showing.
  const selectionGuard = useRef(IDLE_GUARD);
  const shownList = useRef<ShownList>({ firstRow: "", selected: "" });
  // The day selected when the search started: each query opens on the first match from it, and
  // clearing the search returns to it unless the user moved to a result.
  const searchStart = useRef<string | null>(null);
  const lastQuery = useRef("");
  const resultsChangedAt = useRef(0);
  const applyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typedText = useRef("");
  // The timer calls this render's applyText, so it sees the current selection.
  const applyRef = useRef<(text: string) => void>(() => undefined);
  useEffect(() => () => clearTimeout(applyTimer.current ?? undefined), []);

  function onSearchTextChange(text: string) {
    setSearchText(text);
    typedText.current = text;
    if (applyTimer.current) return; // already due, with whatever has been typed by then
    if (applyDelay(Date.now(), resultsChangedAt.current) === 0) applyText(text);
    else scheduleApply();
  }

  // Checked again when due: rows that reached Raycast after the timer was set restart the wait.
  function scheduleApply() {
    applyTimer.current = setTimeout(
      () => {
        applyTimer.current = null;
        if (applyDelay(Date.now(), resultsChangedAt.current) > 0) scheduleApply();
        else applyRef.current(typedText.current);
      },
      applyDelay(Date.now(), resultsChangedAt.current),
    );
  }

  function applyText(text: string) {
    resultsChangedAt.current = Date.now();
    const next = queryOf(text);
    const guard = selectionGuard.current;
    if (next && !guard.searching) {
      setFrozenWindow(monthKey);
      searchStart.current = selectedKey;
    }
    if (!next && guard.searching) {
      const start = searchStart.current;
      setFrozenWindow(null);
      setSelectedKey((sel) => dayAfterSearch(guard, start ?? sel, sel));
      searchStart.current = null;
    }
    selectionGuard.current = changeQuery(guard, lastQuery.current, next);
    lastQuery.current = next;
    setAppliedText(text);
  }
  applyRef.current = applyText;

  function onSelectionChange(id: string | null) {
    const { day, guard } = readSelection(id, selectionGuard.current, shownList.current);
    selectionGuard.current = guard;
    if (day) setSelectedKey(day);
  }

  /**
   * A move the user asked for (Today, Go to Date, next week…). During a search it clears the search
   * bar, since the day is rarely a result and Raycast would select a result in its place.
   */
  function select(key: string) {
    selectionGuard.current = pickDay(selectionGuard.current);
    lastQuery.current = "";
    searchStart.current = null;
    clearTimeout(applyTimer.current ?? undefined);
    applyTimer.current = null;
    if (searching || searchText) {
      resultsChangedAt.current = Date.now();
      setFrozenWindow(null);
      setSearchText("");
      setAppliedText("");
    }
    setSelectedKey(key);
  }

  // With no search running, the hook gets no window: it reads the saved results for its arguments
  // in every render, and a saved search range covers two years of events, 1–2 MB (RAY-46).
  const searchArgs: [string, string] = searching ? [windowKey, scopeArg] : ["", ""];
  const { data: searchData, isLoading: searchLoading } = useCachedPromise(loadSearchRange, searchArgs, {
    execute: searching,
    keepPreviousData: true,
    onError: () => undefined,
  });
  const searchSet =
    searching && searchData && searchData.scopeArg === scopeArg && searchData.anchorKey === windowKey
      ? searchData
      : undefined;
  const results = useMemo(() => {
    if (!searchSet || words.length === 0) return [];
    const days: Date[] = [];
    for (let d = parseDayKey(searchSet.from); dayKey(d) <= searchSet.to; d = addDays(d, 1)) days.push(d);
    const all = eventsByDay(searchSet.events, days);
    return days
      .map((d) => {
        const events = all.get(dayKey(d)) ?? [];
        return { day: d, events, matches: events.filter((e) => eventMatches(e, words)) };
      })
      .filter((r) => r.matches.length > 0);
  }, [searchSet, appliedText]);
  // New rows arriving by themselves (the first results loading, fresher data) count as a change too.
  useEffect(() => {
    resultsChangedAt.current = Date.now();
  }, [results]);

  // A new query, or new results for it (fresher data, another calendar scope), selects its match:
  // the first on or after the day the search started from (RAY-14). Done while rendering, so the
  // rows and their selection reach Raycast together, which is when Raycast applies the selection.
  const aimKey = searching ? query : "";
  const [aimed, setAimed] = useState<{ key: string; data?: object }>({ key: "" });
  if (searching ? searchSet && (aimed.key !== aimKey || aimed.data !== searchSet) : aimed.key !== "") {
    setAimed({ key: aimKey, data: searchSet });
    if (searching) {
      const days = results.map((r) => dayKey(r.day));
      const fresh = aimed.key !== aimKey;
      const aim = aimFor(selectionGuard.current, days, selectedKey, searchStart.current ?? selectedKey, fresh);
      selectionGuard.current = aim.guard;
      if (aim.day && aim.day !== selectedKey) setSelectedKey(aim.day);
    }
  }

  shownList.current = searching
    ? {
        firstRow: results.length > 0 ? rowId(dayKey(results[0].day), true) : "",
        selected: rowId(selectedKey, true),
        results: new Set(results.map((r) => rowId(dayKey(r.day), true))),
      }
    : { firstRow: dayKey(listDays[0]), selected: selectedKey };

  const reloadRef = useRef<() => void>(() => undefined);
  // Try Again and Refresh: the list of calendars too, which fails along with the events when access is off
  function reloadAll() {
    reloadRef.current();
    reloadCalendars();
    // Events that come back unchanged start no draw by themselves
    if (specs.length > 0) redraw();
  }
  const { data, isLoading, error, revalidate } = useCachedPromise(loadWindow, [windowKey, scopeArg], {
    keepPreviousData: true,
    onError: (e) => {
      if (e instanceof CalendarAccessError || e instanceof HelperMissingError) return; // shown in the empty view instead
      void showFailureToast(e, {
        title: "Couldn't load events",
        primaryAction: { title: "Try Again", onAction: () => reloadAll() },
      });
    },
  });
  // While the next window loads, the previous one (same scope) still covers most of the list and
  // always the newly selected month, so keep using it instead of blanking out.
  const usable = data && data.scopeArg === scopeArg ? data : undefined;
  const byDay = useMemo(() => eventsByDay(usable?.events ?? [], listDays), [usable, listDays]);
  // Each row's text, worked out when the events change rather than on every move: moving the
  // selection re-renders every row (RAY-46).
  const listTexts = useMemo(
    () => new Map(listDays.map((d) => [dayKey(d), dayText(d, byDay.get(dayKey(d)) ?? [])])),
    [listDays, byDay],
  );

  // Grids for every month in the window that the loaded events fully cover.
  const specs = useMemo<GridSpec[]>(() => {
    const out: GridSpec[] = [];
    const add = (k: string, events: CalEvent[]) => {
      if (out.some((g) => g.monthKey === k)) return;
      const b = buildMonth(k, events, todayKey);
      out.push({ monthKey: k, weekNumbers: b.weekNumbers, cells: b.cells });
    };
    if (usable) {
      for (const k of windowMonths(windowKey)) {
        const g = monthGrid(parseDayKey(k), GRID_WEEKS);
        if (usable.from <= dayKey(g[0]) && dayKey(g[g.length - 1]) <= usable.to) add(k, usable.events);
      }
    }
    return out;
  }, [usable, windowKey, todayKey]);

  const wantedDraw = useMemo(() => drawKey(specs, scopeArg, dark), [specs, scopeArg, dark]);
  const {
    data: rendered,
    isLoading: drawing,
    revalidate: redraw,
  } = usePromise(renderAll, [specs, scopeArg, dark], {
    execute: specs.length > 0,
    onData: ({ failed }) => {
      for (const f of failed) console.error(`Couldn't draw ${f.monthKey}`, f.error);
    },
  });
  // Remember every grid drawn, across launches too: on open, the last images for this month and
  // its neighbours show immediately (stale-while-revalidate) and are swapped for fresh ones once
  // the redraw finishes. Entries whose files were pruned from disk are dropped.
  const [savedGrids, setSavedGrids] = useCachedState<Record<string, MonthRender>>("navigate-calendar-grids", {});
  const gridCache = useRef<Map<string, MonthRender> | null>(null);
  if (!gridCache.current) {
    gridCache.current = new Map(
      Object.entries(savedGrids).filter(([, r]) => r.urls.length > 0 && existsSync(fileURLToPath(r.urls[0]))),
    );
  }
  if (rendered) {
    for (const [k, r] of rendered.grids) {
      gridCache.current.set(`${rendered.scopeArg}|${rendered.dark}|${k}`, r);
    }
  }
  useEffect(() => {
    if (!rendered) return;
    setSavedGrids((prev) => {
      const next = { ...prev };
      for (const [k, r] of rendered.grids) {
        const key = `${rendered.scopeArg}|${rendered.dark}|${k}`;
        delete next[key]; // re-insert so the newest entries sort last
        next[key] = r;
      }
      const keys = Object.keys(next);
      for (const k of keys.slice(0, Math.max(0, keys.length - MAX_SAVED_GRIDS))) delete next[k];
      return next;
    });
  }, [rendered]);
  const gridFor = (d: Date) => gridCache.current?.get(`${scopeArg}|${dark}|${dayKey(firstOfMonth(d))}`);
  // A month drawn before keeps its last picture, even when drawing it again fails.
  const couldntDraw = (d: Date) => !gridFor(d) && drawFailed(dayKey(firstOfMonth(d)), wantedDraw, drawing, rendered);
  const awaitingGrid = !gridFor(selected) && !couldntDraw(selected);

  // Live updates: reload when the calendar database changes (an event added, moved, deleted or
  // canceled in any app, or arriving by sync) while the window is open
  reloadRef.current = () => {
    revalidate();
  };
  useEffect(() => watchCalendars(() => reloadRef.current()), []);

  function go(target: Date) {
    select(dayKey(target));
  }

  function onEventCreated(d: Date) {
    go(d);
    revalidate();
  }

  function goMonth(delta: number) {
    select(dayKey(addMonthsClamped(selected, delta)));
  }

  async function onSetSaved(id: string) {
    reloadSets();
    setScope(`set:${id}`);
  }

  async function removeSet(set: CalendarSet) {
    const ok = await confirmAlert({
      title: `Delete “${set.name}”?`,
      message: "Only the set is removed. Calendars and events are not touched.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    await deleteCalendarSet(set.id);
    setScope("all");
    reloadSets();
    await showToast({ style: Toast.Style.Success, title: "Set deleted", message: set.name });
  }

  if (error instanceof CalendarAccessError || error instanceof HelperMissingError || (error && !data)) {
    const denied = error instanceof CalendarAccessError && error.kind === "denied";
    const title = denied
      ? "No calendar access"
      : error instanceof HelperMissingError
        ? "Calendar helper missing"
        : "Couldn't load events";
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Search…">
        <List.EmptyView
          icon={denied ? Icon.Lock : Icon.Warning}
          title={title}
          description={error.message}
          actions={
            <ActionPanel>
              {denied && (
                <Action.Open title="Open Calendar Privacy Settings" icon={Icon.Gear} target={CALENDAR_PRIVACY_URL} />
              )}
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={reloadAll} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const weeks = Array.from({ length: listDays.length / 7 }, (_, w) => listDays.slice(w * 7, w * 7 + 7));
  const fmtShort = (d: Date) => formatDate(d, { month: "short", day: "numeric" });
  const bySource = new Map<string, CalendarItem[]>();
  for (const c of calendars ?? []) bySource.set(c.source, [...(bySource.get(c.source) ?? []), c]);
  // The chosen scope's title also names the selected day's month, which the closed dropdown shows.
  const monthLabel = formatDate(month, { month: "short", year: "numeric" });
  const scopeTitle = (value: string, title: string) => scopeItemTitle(title, value === scope, monthLabel);

  const setActions = (
    <ActionPanel.Section title="Calendar Sets">
      <Action.Push
        title="New Calendar Set…"
        icon={Icon.Plus}
        shortcut={SHORTCUTS.newSet}
        target={
          <CalendarSetForm
            calendars={calendars ?? []}
            initialIds={scope.startsWith("cal:") ? [scope.slice(4)] : undefined}
            onSaved={onSetSaved}
          />
        }
      />
      {currentSet && (
        <Action.Push
          title={`Edit “${currentSet.name}”…`}
          icon={Icon.Pencil}
          shortcut={SHORTCUTS.editSet}
          target={<CalendarSetForm calendars={calendars ?? []} existing={currentSet} onSaved={onSetSaved} />}
        />
      )}
      {currentSet && (
        <Action
          title={`Delete “${currentSet.name}”`}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={SHORTCUTS.deleteSet}
          onAction={() => removeSet(currentSet)}
        />
      )}
    </ActionPanel.Section>
  );

  const placeholder = gridPlaceholder();

  function renderDay(d: Date, events: CalEvent[], matches?: CalEvent[]) {
    const key = dayKey(d);
    const text = (!matches && listTexts.get(key)) || dayText(d, events);
    const grid = gridFor(d);
    const isToday = key === todayKey;
    const nextMeeting = text.meetings.find((e) => new Date(e.end) > new Date());
    // The grid is all the markdown holds: anything under it overflows Raycast's box (see
    // detail-layout.ts). Until it loads, a blank keeps its space, so the rows below don't jump.
    const failed = couldntDraw(d);
    const markdown = grid ? gridImage(grid, gridIndex(d)) : failed ? DRAW_FAILED_MARKDOWN : placeholder;
    return (
      <List.Item
        key={key}
        id={rowId(key, !!matches)}
        title={text.title}
        subtitle={matches ? matchTitle(matches) : undefined}
        accessories={matches ? [matchCalendar(matches[0]), { text: rowTime(matches[0], d) }] : loadAccessory(text.load)}
        icon={
          isToday
            ? { value: "⭐", tooltip: text.hasAllDay ? "Today · has all-day events" : "Today" }
            : text.hasAllDay
              ? { value: { source: allDayMarker(dark) }, tooltip: "All-day events" }
              : { source: transparentIcon() }
        }
        detail={
          // Search results show no detail pane, so their titles and times get the full width.
          matches ? undefined : (
            <List.Item.Detail markdown={markdown} metadata={<DayMetadata day={d} events={events} />} />
          )
        }
        actions={
          <ActionPanel>
            <Action.Push title="Show Events" icon={Icon.List} target={<DayEvents day={d} events={events} />} />
            {/* Second, so Raycast gives it ⌘↵ itself */}
            {nextMeeting && (
              <Action.OpenInBrowser
                title={`Join ${nextMeeting.title || "Meeting"}`}
                icon={Icon.Video}
                url={meetingLink(nextMeeting) as string}
              />
            )}
            <Action.Push
              title="New Event…"
              icon={Icon.Plus}
              shortcut={SHORTCUTS.newEvent}
              target={<QuickCreate day={d} onCreated={onEventCreated} />}
            />
            <PeriodicNoteActions day={d} events={events} />
            <ActionPanel.Section title="Navigate">
              <Action title="Today" icon={Icon.Sun} shortcut={SHORTCUTS.today} onAction={() => go(today)} />
              <Action.Push
                title="Go to Date…"
                icon={Icon.Calendar}
                shortcut={SHORTCUTS.goToDate}
                target={<GoToDate onPick={go} />}
              />
              <Action
                title="Previous Day"
                icon={Icon.ArrowLeft}
                shortcut={SHORTCUTS.prevDay}
                onAction={() => go(addDays(d, -1))}
              />
              <Action
                title="Next Day"
                icon={Icon.ArrowRight}
                shortcut={SHORTCUTS.nextDay}
                onAction={() => go(addDays(d, 1))}
              />
              <Action
                title="Previous Week"
                icon={Icon.ChevronUp}
                shortcut={SHORTCUTS.prevWeek}
                onAction={() => go(addDays(d, -7))}
              />
              <Action
                title="Next Week"
                icon={Icon.ChevronDown}
                shortcut={SHORTCUTS.nextWeek}
                onAction={() => go(addDays(d, 7))}
              />
              <Action
                title="Previous Month"
                icon={Icon.ChevronLeft}
                shortcut={SHORTCUTS.prevMonth}
                onAction={() => goMonth(-1)}
              />
              <Action
                title="Next Month"
                icon={Icon.ChevronRight}
                shortcut={SHORTCUTS.nextMonth}
                onAction={() => goMonth(1)}
              />
            </ActionPanel.Section>
            {setActions}
            <ActionPanel.Section>
              <Action
                title="Show Day in Calendar"
                icon={Icon.AppWindow}
                shortcut={SHORTCUTS.showDay}
                onAction={() => showDayInCalendar(d)}
              />
              <Action
                title={failed ? "Try Again" : "Refresh"}
                icon={Icon.ArrowClockwise}
                shortcut={SHORTCUTS.refresh}
                onAction={reloadAll}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  const monthsOfResults = new Map<string, typeof results>();
  for (const r of results) {
    const k = dayKey(firstOfMonth(r.day));
    monthsOfResults.set(k, [...(monthsOfResults.get(k) ?? []), r]);
  }

  return (
    <List
      isLoading={searching ? searchLoading : isLoading || awaitingGrid}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={onSearchTextChange}
      isShowingDetail={!searching}
      searchBarPlaceholder="Search…"
      selectedItemId={listSelection(selectedKey, searching, results.length)}
      onSelectionChange={onSelectionChange}
      searchBarAccessory={
        <List.Dropdown tooltip="Calendars" value={scope} onChange={setScope}>
          <List.Dropdown.Item title={scopeTitle("all", "All Calendars")} value="all" icon={Icon.Calendar} />
          <List.Dropdown.Section title="Sets">
            {(sets ?? []).map((s) => (
              <List.Dropdown.Item
                key={s.id}
                title={scopeTitle(`set:${s.id}`, s.name)}
                value={`set:${s.id}`}
                icon={Icon.Layers}
              />
            ))}
          </List.Dropdown.Section>
          {Array.from(bySource.entries()).map(([source, cals]) => (
            <List.Dropdown.Section key={source} title={source}>
              {cals.map((c) => (
                <List.Dropdown.Item
                  key={c.id}
                  title={scopeTitle(`cal:${c.id}`, c.title)}
                  value={`cal:${c.id}`}
                  icon={calendarDot(c.color)}
                />
              ))}
            </List.Dropdown.Section>
          ))}
        </List.Dropdown>
      }
    >
      {searching && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={searchLoading && !searchSet ? "Searching…" : "No matching events"}
          description="Searches titles, calendars and locations 12 months either side of the month you were on"
        />
      )}
      {searching &&
        Array.from(monthsOfResults.entries()).map(([k, rs]) => (
          <List.Section key={k} title={formatDate(parseDayKey(k), { month: "long", year: "numeric" })}>
            {rs.map((r) => renderDay(r.day, r.events, r.matches))}
          </List.Section>
        ))}
      {!searching &&
        weeks.map((week) => (
          <List.Section key={dayKey(week[0])} title={`${fmtShort(week[0])} – ${fmtShort(week[6])}`}>
            {week.map((d) => renderDay(d, byDay.get(dayKey(d)) ?? []))}
          </List.Section>
        ))}
    </List>
  );
}
