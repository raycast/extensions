// The Next Event widget: a card above Root Search with the event that's on now or the next one, by the
// rule and from the calendars Navigate Calendar uses. A click (its first action) joins the meeting, or
// opens the event in Calendar when it has no link.
// It's a Stats card with one item, the event's title as its large value. Raycast's Status card draws its
// title small and grey, over a bold subtitle.
// It runs without anyone asking for it, so it never asks for calendar access by itself: only its button does.
import {
  Action,
  ActionPanel,
  Cache,
  Icon,
  Toast,
  Widget,
  open,
  openExtensionPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { askForAccess } from "../calendar-access";
import { loadCalendarSets } from "../calendar-sets";
import { type CalEvent, calendarAppUrl, dayKey, loadUpcoming, meetingLink, watchCalendars } from "../events";
import { nextEventCard, nextUp } from "../next-up";
import { createdLogMessage } from "../log-script";
import { openLogNote, vaultIsSet } from "../obsidian";
import { SCOPE_KEY, idsForArg, scopeIsValid, scopeToArg, storedScope } from "../scope";
import { everySecond } from "../time-entries/watch";
import { CALENDAR_PRIVACY_URL, CalendarAccessError, HelperMissingError, helperPath, listCalendars } from "../utils";
import { VaultFolderError } from "../vault-folder.ts";

// Raycast stops a card's action after 30 seconds. All of it gets 27, and Obsidian 20 of those to open,
// which leaves time to open the note once it's up.
const OBSIDIAN_WAIT_MS = 20000;
const LOG_NOTE_MS = 27000;

// Raycast stops a card's refresh after 30 seconds too. Reading the events can take 15 of those.
const CALENDARS_MS = 10000;

// How long the button waits for an answer to macOS's dialog, within an action's 30 seconds
const ASK_SECONDS = 25;

// While Raycast has never been asked, how often the card looks for access given some other way
const RECHECK_MS = 10000;

type Problem = { title: string; subtitle: string; access?: "denied" | "notAsked" };
type Loaded = { events: CalEvent[] } | { problem: Problem };

// The choice made in Navigate Calendar. A new Cache each time, so a choice made since is seen.
function readScope(): string {
  return storedScope(new Cache().get(SCOPE_KEY));
}

// A deleted set or calendar falls back to all calendars, as in Navigate Calendar
async function load(scope: string): Promise<Loaded> {
  try {
    const sets = scope.startsWith("set:") ? await loadCalendarSets() : [];
    const calendars = scope.startsWith("cal:") ? await listCalendars(CALENDARS_MS, false) : [];
    const valid = scopeIsValid(scope, sets, calendars) ? scope : "all";
    return { events: await loadUpcoming(idsForArg(scopeToArg(valid, sets)), false) };
  } catch (error) {
    return problemFrom(error);
  }
}

function problemFrom(error: unknown): { problem: Problem } {
  const subtitle = error instanceof Error ? error.message : String(error);
  if (error instanceof HelperMissingError) return { problem: { title: "Calendar helper missing", subtitle } };
  const kind = error instanceof CalendarAccessError ? error.kind : null;
  if (kind === "denied") return { problem: { title: "No calendar access", subtitle, access: kind } };
  if (kind === "notAsked") {
    const why = "Raycast needs it to show your next event";
    return { problem: { title: "Calendar access needed", subtitle: why, access: kind } };
  }
  return { problem: { title: "Couldn't read your calendars", subtitle } };
}

async function runLogNote(e: CalEvent) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Opening log note…" });
  try {
    const r = await openLogNote(e, dayKey(new Date(e.start)), OBSIDIAN_WAIT_MS, LOG_NOTE_MS);
    if (r.status === "created") await showHUD(createdLogMessage(r));
    else await toast.hide();
  } catch (error) {
    if (error instanceof VaultFolderError) {
      await toast.hide();
      await openExtensionPreferences();
      await showHUD(`⚠ ${error.message}`);
      return;
    }
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't open the log note";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}

export default function NextEventWidget() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [scope, setScope] = useState(readScope);
  const today = dayKey(now);

  // Goes up to read the events again and start a new watcher: one that had no access has exited
  const [run, setRun] = useState(0);
  // The newest read's number. An older read that ends later is dropped.
  const latest = useRef(0);
  const asking = useRef(false);

  // Reads the events again when the calendars chosen, the day or the calendar database changes
  useEffect(() => {
    let stopped = false;
    const reload = async () => {
      if (stopped) return;
      const mine = ++latest.current;
      const result = await load(scope);
      if (!stopped && mine === latest.current) {
        setNow(new Date());
        setLoaded(result);
      }
    };
    void reload();
    const stopWatching = watchCalendars(() => void reload(), false);
    return () => {
      stopped = true;
      stopWatching();
    };
  }, [scope, today, run]);

  // Access given some other way (Navigate Calendar, or an answer after the button stopped waiting) sends
  // the card nothing. Each read that finds none sets the next, so a slow one is never cut off.
  useEffect(() => {
    if (!loaded || !("problem" in loaded) || loaded.problem.access !== "notAsked") return;
    const timer = setTimeout(() => setRun((n) => n + 1), RECHECK_MS);
    return () => clearTimeout(timer);
  }, [loaded]);

  // The card can come back within seconds of a choice made in Navigate Calendar, before Raycast has
  // stopped it, so it looks for a new choice each second. The countdown moves as each minute begins.
  useEffect(
    () =>
      everySecond(() => {
        setScope(readScope());
        const time = new Date();
        setNow((shown) => (Math.floor(shown.getTime() / 60000) === Math.floor(time.getTime() / 60000) ? shown : time));
      }),
    [],
  );

  const problem = loaded && "problem" in loaded ? loaded.problem : null;
  const up = loaded && "events" in loaded ? nextUp(loaded.events, now) : undefined;
  const card = nextEventCard(up, now);
  const link = up && meetingLink(up.event);

  function startOver() {
    setLoaded(null);
    setRun((n) => n + 1);
  }

  async function allowAccess() {
    if (asking.current) return;
    asking.current = true;
    try {
      await askForAccess(helperPath(), ASK_SECONDS);
      startOver();
    } catch (error) {
      if (error instanceof CalendarAccessError && error.kind === "timeout") return startOver();
      latest.current++; // a read still under way doesn't replace the answer
      setLoaded(problemFrom(error));
    } finally {
      asking.current = false;
    }
  }

  return (
    <Widget.Stats
      isLoading={!loaded}
      actions={
        problem?.access === "notAsked" ? (
          <ActionPanel>
            <Action title="Allow Calendar Access" icon={Icon.Calendar} onAction={allowAccess} />
          </ActionPanel>
        ) : problem ? (
          <ActionPanel>
            {problem.access === "denied" && (
              <Action.Open title="Open Calendar Privacy Settings" icon={Icon.Gear} target={CALENDAR_PRIVACY_URL} />
            )}
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={startOver} />
          </ActionPanel>
        ) : up ? (
          <ActionPanel>
            {link && <Action.OpenInBrowser title="Join Meeting" icon={Icon.Video} url={link} />}
            <Action title="Open in Calendar" icon={Icon.Calendar} onAction={() => open(calendarAppUrl(up.event))} />
            {vaultIsSet() && (
              <Action
                title="Open Log Note"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                onAction={() => runLogNote(up.event)}
              />
            )}
          </ActionPanel>
        ) : undefined
      }
    >
      {up && <Widget.Stats.Item value={card.title} title={card.subtitle ?? ""} tooltip={card.title} />}
      <Widget.EmptyState title={problem?.title ?? card.title} subtitle={problem?.subtitle} />
    </Widget.Stats>
  );
}
