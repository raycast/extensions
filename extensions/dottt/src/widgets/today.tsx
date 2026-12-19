import { Action, ActionPanel, Color, Icon, Image, Widget, environment } from "@raycast/api";
import { statSync } from "node:fs";
import { ReactNode, useCallback, useEffect, useState } from "react";

import {
  AGENDA_PATH,
  AgendaEvent,
  DEMO_PATH,
  DEMO_TTL_MS,
  LoadResult,
  isInProgress,
  isJoinable,
  isStale,
  loadAgenda,
  nextAfterToday,
  nowEpoch,
  pageDots,
  paginate,
  primaryJoin,
  relativeLabel,
  remainingToday,
  secondsUntilNextChange,
} from "../agenda";

const DOWNLOAD_URL = "https://dottt.app";
const TOGGLE_URL = "dottt://toggle";

/** Upcoming meetings this close to starting get an orange countdown. */
const SOON_SECONDS = 15 * 60;

/**
 * Rows layout fills columns of three, so a fourth meeting would start a second
 * column on wider cards. Pages of three keep it to one column at every size:
 * what's on now or next, plus the next couple. The rest are paged in here
 * (Raycast's own paging would bring the second column back).
 */
const PAGE_SIZE = 3;

/** Back to the first page after this long without paging */
const PAGE_RESET_MS = 60_000;

/** While the card is visible: re-read the file and refresh "in 12m" labels. */
const TICK_MS = 20_000;

const PROVIDER_NAMES: Record<string, string> = {
  meet: "Google Meet",
  zoom: "Zoom",
  teams: "Teams",
  webex: "Webex",
};

export default function Today() {
  const [result, setResult] = useState<LoadResult>();
  const [now, setNow] = useState(nowEpoch);
  const [page, setPage] = useState(0);

  // Paging is a quick look ahead; drift back to what's on now
  useEffect(() => {
    if (page === 0) return;
    const timer = setTimeout(() => setPage(0), PAGE_RESET_MS);
    return () => clearTimeout(timer);
  }, [page]);

  const reload = useCallback(async () => {
    setResult(await loadAgenda(agendaPath()));
    setNow(nowEpoch());
  }, []);

  useEffect(() => {
    reload();
    const timer = setInterval(reload, TICK_MS);
    return () => clearInterval(timer);
  }, [reload]);

  // Also re-render right when a meeting starts, ends or becomes joinable, between ticks
  const allToday = result?.status === "ok" ? remainingToday(result.agenda, now) : [];
  const shown = paginate(allToday, page, PAGE_SIZE);
  const dots = pageDots(shown);
  const events = shown.items;
  useEffect(() => {
    const seconds = secondsUntilNextChange(allToday, now);
    if (seconds === undefined || seconds * 1000 > TICK_MS) return;
    const timer = setTimeout(() => setNow(nowEpoch()), seconds * 1000 + 250);
    return () => clearTimeout(timer);
  }, [allToday, now]);

  const isLoading = result === undefined;
  // Enter on the card joins this one. Raycast puts the card's actions first
  // unless the page shows a single item with actions, so this is how a
  // running meeting gets a one-key join at every card size.
  // Always from the whole day, so Enter joins what's on now from any page.
  const joinNow = primaryJoin(allToday, now);

  const pageActions = shown.count > 1 && (
    <ActionPanel.Section title={`Page ${shown.index + 1} of ${shown.count}`}>
      {shown.remaining > 0 && (
        <Action
          title="Next Meetings"
          icon={Icon.ChevronDown}
          shortcut={{ modifiers: ["cmd", "shift"], key: "j" }}
          onAction={() => setPage(shown.index + 1)}
        />
      )}
      {shown.index > 0 && (
        <Action
          title="Previous Meetings"
          icon={Icon.ChevronUp}
          shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
          onAction={() => setPage(shown.index - 1)}
        />
      )}
    </ActionPanel.Section>
  );
  const stale = result?.status === "ok" && isStale(result.agenda, now);

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {joinNow?.join && (
            <Action.Open
              title={`Join ${joinNow.title}`}
              icon={{ source: Icon.Video, tintColor: Color.Green }}
              target={joinNow.join.dotttUrl}
            />
          )}
          {result?.status === "missing" ? (
            <Action.OpenInBrowser title="Get Dottt" icon={Icon.Download} url={DOWNLOAD_URL} />
          ) : (
            <Action.Open title="Open Dottt" icon={Icon.Calendar} target={TOGGLE_URL} />
          )}
          {pageActions}
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={reload} />
        </ActionPanel>
      }
    >
      <EmptyState result={result} now={now} />
      {events.map((event, index) => (
        <EventItem
          key={event.id}
          event={event}
          now={now}
          isPrimaryJoin={event.id === joinNow?.id}
          staleNote={index === 0 && stale ? result : undefined}
          pager={pagerSlot(index, events.length)}
          pagerImage={dots && `pager-${dots.dots}-${dots.current}.png`}
          pagerLabel={`Page ${shown.index + 1} of ${shown.count} · ⌘⇧J / ⌘⇧K`}
          pageActions={pageActions}
        />
      ))}
    </Widget.List>
  );
}

function EventItem(props: {
  event: AgendaEvent;
  now: number;
  isPrimaryJoin: boolean;
  staleNote?: LoadResult;
  /** "indicator" on the middle row, "spacer" on the others (keeps titles aligned) */
  pager: "indicator" | "spacer";
  /** Page dots image; undefined when everything fits on one page */
  pagerImage?: string | false;
  pagerLabel: string;
  pageActions: ReactNode;
}) {
  const { event, now } = props;
  const inProgress = isInProgress(event, now);
  const startsSoon = !inProgress && event.startEpoch - now <= SOON_SECONDS;
  const joinable = isJoinable(event, now);
  const provider = event.join?.provider ? PROVIDER_NAMES[event.join.provider] : undefined;
  const joinTitle = provider ? `Join ${provider}` : "Join Meeting";

  const accessories: Widget.Accessory[] = [];
  if (props.staleNote?.status === "ok") {
    accessories.push({
      icon: { source: Icon.Warning, tintColor: Color.Orange },
      tooltip: staleTooltip(props.staleNote.agenda.syncedAtEpoch, now),
    });
  }
  if (joinable) {
    // The visible "button": green so it reads as an action, not a status
    accessories.push({
      icon: { source: Icon.Video, tintColor: Color.Green },
      text: { value: "Join", color: Color.Green },
      tooltip: props.isPrimaryJoin ? `${joinTitle} (Enter)` : joinTitle,
    });
  }
  accessories.push({
    text: {
      value: relativeLabel(event, now),
      color: inProgress ? Color.Green : startsSoon ? Color.Orange : undefined,
    },
    tooltip: `${formatTime(event.startEpoch)} – ${formatTime(event.endEpoch)}${event.join ? ` · ${provider ?? "meeting"} link` : ""}`,
  });
  if (props.pagerImage) {
    // Page indicator: all the dots stacked tightly in one image on the middle
    // row (scripts/pager-icons.ts), so they read as one control rather than a
    // dot per meeting. Other rows get a blank of the same size so the
    // countdowns stay lined up.
    accessories.push(
      props.pager === "indicator"
        ? { icon: { source: props.pagerImage, tintColor: Color.PrimaryText }, tooltip: props.pagerLabel }
        : { icon: "pager-blank.png" },
    );
  }

  return (
    <Widget.List.Item
      id={event.id}
      title={event.title}
      icon={{ value: eventIcon(event, now), tooltip: event.calendar?.name ?? "Calendar" }}
      accessories={accessories}
      actions={
        <ActionPanel>
          {event.join && <Action.Open title={joinTitle} icon={Icon.Video} target={event.join.dotttUrl} />}
          <Action.Open title="Open Dottt" icon={Icon.Calendar} target={TOGGLE_URL} />
          {event.join && <Action.CopyToClipboard title="Copy Meeting Link" icon={Icon.Link} content={event.join.url} />}
          {props.pageActions}
        </ActionPanel>
      }
    />
  );
}

function EmptyState(props: { result?: LoadResult; now: number }) {
  const { result, now } = props;

  switch (result?.status) {
    case "missing":
      return <Widget.EmptyState title="Dottt not found" subtitle="Install or update Dottt (0.14 or later)" />;
    case "unsupported":
      return (
        <Widget.EmptyState title="Update this extension" subtitle="Dottt's agenda format is newer than it supports" />
      );
    case "error":
      return <Widget.EmptyState title="Couldn't read Dottt's agenda" subtitle="Reload, or reopen Dottt" />;
    case "ok": {
      const next = nextAfterToday(result.agenda, now);
      return (
        <Widget.EmptyState
          title="No more meetings today"
          subtitle={
            next ? `Next: ${next.title}, ${formatDay(next.startEpoch)} ${formatTime(next.startEpoch)}` : undefined
          }
        />
      );
    }
    default:
      return <Widget.EmptyState title="No more meetings today" />;
  }
}

/** Colored dot in the event's color; a progress ring while it's running. */
function eventIcon(event: AgendaEvent, now: number): Image.ImageLike {
  const tintColor = event.color ?? Color.Blue;
  if (!isInProgress(event, now)) return { source: Icon.CircleFilled, tintColor };

  const elapsed = (now - event.startEpoch) / (event.endEpoch - event.startEpoch);
  const source =
    elapsed < 0.25
      ? Icon.CircleProgress25
      : elapsed < 0.5
        ? Icon.CircleProgress50
        : elapsed < 0.75
          ? Icon.CircleProgress75
          : Icon.CircleProgress100;
  return { source, tintColor };
}

/** The real agenda, or `npm run demo`'s fake one in development builds. */
function agendaPath(): string {
  if (!environment.isDevelopment) return AGENDA_PATH;
  try {
    if (Date.now() - statSync(DEMO_PATH).mtimeMs < DEMO_TTL_MS) return DEMO_PATH;
  } catch {
    // No demo file: use the real agenda
  }
  return AGENDA_PATH;
}

/** The indicator sits on the middle row, centered on the card's height. */
function pagerSlot(index: number, rows: number): "indicator" | "spacer" {
  return index === Math.floor((rows - 1) / 2) ? "indicator" : "spacer";
}

function formatTime(epoch: number): string {
  return new Date(epoch * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function formatDay(epoch: number): string {
  const date = new Date(epoch * 1000);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date.toDateString() === tomorrow.toDateString()) return "tomorrow";
  return date.toLocaleDateString(undefined, { weekday: "short" });
}

function staleTooltip(syncedAtEpoch: number | null, now: number): string {
  if (syncedAtEpoch == null) return "Dottt hasn't synced since it launched";
  const minutes = Math.round((now - syncedAtEpoch) / 60);
  const age = minutes < 90 ? `${minutes}m` : `${Math.round(minutes / 60)}h`;
  return `Last synced ${age} ago. Is Dottt running?`;
}
