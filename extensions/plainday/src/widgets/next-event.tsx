// The Next Event widget: a card above Root Search with the event that's on now or the next one, by the
// rule and from the calendars Navigate Calendar uses. A click (its first action) joins the meeting, or
// opens the event in Calendar when it has no link.
// It's a Stats card with one item, the event's title as its large value. Raycast's Status card draws its
// title small and grey, over a bold subtitle.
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
import { useEffect, useState } from "react";
import { loadCalendarSets } from "../calendar-sets";
import { type CalEvent, calendarAppUrl, dayKey, loadUpcoming, meetingLink, watchCalendars } from "../events";
import { nextEventCard, nextUp } from "../next-up";
import { createdLogMessage } from "../log-script";
import { openLogNote, vaultIsSet } from "../obsidian";
import { SCOPE_KEY, idsForArg, scopeIsValid, scopeToArg, storedScope } from "../scope";
import { everySecond } from "../time-entries/watch";
import { CALENDAR_PRIVACY_URL, CalendarAccessError, HelperMissingError, listCalendars } from "../utils";
import { VaultFolderError } from "../vault-folder.ts";

// Raycast stops a card's action after 30 seconds. All of it gets 27, and Obsidian 20 of those to open,
// which leaves time to open the note once it's up.
const OBSIDIAN_WAIT_MS = 20000;
const LOG_NOTE_MS = 27000;

// Raycast stops a card's refresh after 30 seconds too. Reading the events can take 15 of those.
const CALENDARS_MS = 10000;

type Loaded = { events: CalEvent[] } | { problem: { title: string; subtitle: string; denied: boolean } };

// The choice made in Navigate Calendar. A new Cache each time, so a choice made since is seen.
function readScope(): string {
  return storedScope(new Cache().get(SCOPE_KEY));
}

// A deleted set or calendar falls back to all calendars, as in Navigate Calendar
async function load(scope: string): Promise<Loaded> {
  try {
    const sets = scope.startsWith("set:") ? await loadCalendarSets() : [];
    const calendars = scope.startsWith("cal:") ? await listCalendars(CALENDARS_MS) : [];
    const valid = scopeIsValid(scope, sets, calendars) ? scope : "all";
    return { events: await loadUpcoming(idsForArg(scopeToArg(valid, sets))) };
  } catch (error) {
    const denied = error instanceof CalendarAccessError && error.kind === "denied";
    const title =
      error instanceof HelperMissingError
        ? "Calendar helper missing"
        : denied
          ? "No calendar access"
          : "Couldn't read your calendars";
    return { problem: { title, subtitle: error instanceof Error ? error.message : String(error), denied } };
  }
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

  // Reads the events again when the calendars chosen, the day or the calendar database changes
  useEffect(() => {
    let latest = 0;
    const reload = async () => {
      const mine = ++latest;
      const result = await load(scope);
      if (mine === latest) {
        setNow(new Date());
        setLoaded(result);
      }
    };
    void reload();
    const stopWatching = watchCalendars(() => void reload());
    return () => {
      latest = -1;
      stopWatching();
    };
  }, [scope, today]);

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

  async function retry() {
    const result = await load(scope);
    setNow(new Date());
    setLoaded(result);
  }

  return (
    <Widget.Stats
      isLoading={!loaded}
      actions={
        problem ? (
          <ActionPanel>
            {problem.denied && (
              <Action.Open title="Open Calendar Privacy Settings" icon={Icon.Gear} target={CALENDAR_PRIVACY_URL} />
            )}
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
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
