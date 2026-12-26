import { linkingUrl } from "../deeplink";
import { Link, LinkingError } from "../link";
import { calendarDialogSignal, readApplication, runOSA } from "./automation";
import { readWindow } from "./accessibility";
import { CalendarSnapshot, calendarSnapshot, calendarSource, snapshotScript } from "./calendar-file";
import { nativeNoteUrls, notesId } from "./note-urls";

const notesBundle = "com.apple.Notes";

type Note = { id: string; title: string };

export async function notesLinks(includeTitle = true): Promise<Link[]> {
  const notes = await readApplication<Note[]>(
    notesBundle,
    `return (app.selection() || []).map(note => {
       const id = note.id();
       let title = "";
       if (${includeTitle}) {
         try { title = note.name() || ""; } catch (_) {}
       }
       return { id, title };
     });`,
  );
  if (!notes.length) throw new LinkingError("Select a note in Apple Notes first.");
  const native = await nativeNoteUrls(notes.map((note) => note.id));
  return notes.map(({ id, title }) => {
    const raycastUrl = linkingUrl({ kind: "note", id });
    return {
      kind: "item",
      app: "Notes",
      title: title.trim() || "Untitled Note",
      url: native.get(id) ?? raycastUrl,
      raycastUrl,
    };
  });
}

// The AppleScript ID is local to this Mac. Native cross-device note links use a different UUID.
export async function openNote(id: unknown): Promise<void> {
  if (typeof id !== "string" || !notesId.test(id)) throw new LinkingError("Copy a note link from Clipmark first.");
  const result = await runOSA(
    "JavaScript",
    `function run(argv) {
      const app = Application(argv[0]);
      app.activate();
      try {
        const note = app.notes.byId(argv[1]);
        if (note.id() !== argv[1]) return "missing";
        note.show();
        return "opened";
      } catch (error) {
        if (error.errorNumber === -1728 || error.number === -1728) return "missing";
        throw error;
      }
    }`,
    notesBundle,
    id,
  );
  if (result !== "opened") throw new LinkingError("Note not found on this Mac. Check the Notes account and sync.");
}

const calendarBundle = "com.apple.iCal";

type CalendarItem = { id: string; title: string; nativeUrl?: string; start?: number; resolveUid?: boolean };

type CalendarClipboard = {
  ics: string;
  url: string;
  title?: string;
  event?: (CalendarItem & { snapshot?: CalendarSnapshot }) | null;
};

const eventKit = String.raw`
  function eventStore() {
    ObjC.import("EventKit");
    if (Number($.EKEventStore.authorizationStatusForEntityType(0)) === 3) return $.EKEventStore.alloc.init;
  }

  function eventsBetween(store, start, end) {
    const from = $.NSDate.dateWithTimeIntervalSince1970(start / 1000);
    const to = $.NSDate.dateWithTimeIntervalSince1970(end / 1000);
    // JXA passes null as NSNull. EventKit expects nil to include every calendar.
    return store.eventsMatchingPredicate(store.predicateForEventsWithStartDateEndDateCalendars(from, to, undefined));
  }

  function nativeEvent(event, start) {
    const id = ObjC.unwrap(event.calendarItemIdentifier);
    if (!id || id === "." || id === "..") return null;
    let prefix = "";
    if (event.hasRecurrenceRules || event.isDetached) {
      if (start === undefined || event.isAllDay) return null;
      prefix = new Date(start).toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z/";
    }
    return { id, nativeUrl: "ical://ekevent/" + prefix + encodeURIComponent(id) + "?method=show&options=more" };
  }`;

// Some Calendar copies contain only a formatted schedule. Match its title and both instants in the bridge.
const calendarSummary = String.raw`${eventKit}
  function schedule(item) {
    let value = ObjC.unwrap(item.stringForType($("public.utf8-plain-text"))) || "";
    if (!/^Scheduled:\s+/im.test(value)) {
      const rtf = item.dataForType($("public.rtf"));
      if (rtf && !rtf.isNil()) {
        const rich = $.NSAttributedString.alloc.initWithRTFDocumentAttributes(rtf, null);
        if (rich && !rich.isNil()) value = ObjC.unwrap(rich.string) || "";
      }
    }
    const lines = value.split(/[\r\n\u2028\u2029]+/).map(line => line.trim()).filter(Boolean);
    const times = lines.filter(line => /^Scheduled:\s+/i.test(line));
    if (!lines[0] || times.length !== 1 || lines[0] === times[0]) return null;
    return { title: lines[0], time: times[0].replace(/^Scheduled:\s+/i, "") };
  }

  // Calendar scripting can return a series master instead of the selected occurrence.
  // EventKit expands occurrences in a time range. Use it only with existing read access.
  function occurrence(title, start, end) {
    const store = eventStore();
    if (!store) return;
    const events = eventsBetween(store, start, end);
    let found = null;
    for (let i = 0; i < events.count; i++) {
      const event = events.objectAtIndex(i);
      if (Number(event.startDate.timeIntervalSince1970) * 1000 !== start ||
          Number(event.endDate.timeIntervalSince1970) * 1000 !== end ||
          ObjC.unwrap(event.title) !== title) continue;
      if (found) return null;
      found = exportFile ? snapshot(event) : nativeEvent(event, start);
      if (!found) return null;
      found.title = title;
    }
    return found;
  }

  function resolveSchedule(summary) {
    const { title, time } = summary;
    if (!/\b\d{4}\b/.test(time) || (time.match(/\d{1,2}:\d{2}/g) || []).length !== 2) return null;
    const detector = $.NSDataDetector.dataDetectorWithTypesError($.NSTextCheckingTypeDate, null);
    const matches = detector.matchesInStringOptionsRange($(time), 0, $.NSMakeRange(0, time.length));
    if (Number(matches.count) !== 1) return null;
    const date = matches.objectAtIndex(0);
    if (Number(date.range.length) !== time.length || !date.timeZone || date.timeZone.isNil() || !(date.duration > 0)) return null;
    const start = Number(date.date.timeIntervalSince1970) * 1000;
    const end = start + Number(date.duration) * 1000;
    const exact = occurrence(title, start, end);
    if (exact !== undefined) return exact;
    // Calendar automation is only a fallback when EventKit lacks read access.
    let found = null;
    for (const calendar of Application(argv[0]).calendars()) {
      const candidates = calendar.events.whose({ summary: title })();
      for (const event of candidates) {
        if (event.summary() !== title || Number(event.startDate()) !== start || Number(event.endDate()) !== end) continue;
        if (found) return null;
        found = { id: event.uid(), title };
        if (exportFile) {
          found.snapshot = {
            start, end, location: event.location(), notes: event.description(), url: event.url(),
            attendees: (event.attendees.email() || []).filter(Boolean).map(email => "mailto:" + email)
          };
        }
      }
    }
    return found;
  }`;

function calendarEventUrl(text: string): string | undefined {
  if (/[\r\n]/.test(text.trim())) return;
  try {
    const url = new URL(text.trim());
    if (
      url.protocol === "ical:" &&
      url.hostname.toLowerCase() === "ekevent" &&
      !url.port &&
      url.pathname.length > 1 &&
      !url.username &&
      !url.password
    ) {
      return url.href;
    }
  } catch {
    // Calendar did not place a native event URL on the pasteboard.
  }
}

function unescapeCalendar(text: string) {
  return text.replace(/\\([\\,;nN])/g, (_, value: string) => (/[nN]/.test(value) ? "\n" : value));
}

function calendarField(line: string) {
  const name = /^(UID|SUMMARY|DTSTART|RECURRENCE-ID)(?=[:;])/i.exec(line)?.[1].toUpperCase();
  if (!name) return;
  // An iCalendar parameter can contain a quoted URI with its own colon.
  let quoted = false;
  for (let i = name.length; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    if (!quoted && line[i] === ":") return { name, value: unescapeCalendar(line.slice(i + 1)) };
  }
  throw new LinkingError("Could not read the selected Calendar events.");
}

function calendarStart(value = "") {
  const match = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(value);
  if (!match) return;
  const [, year, month, day, hour, minute, second] = match;
  const stamp = `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`;
  const start = Date.parse(stamp);
  if (Number.isFinite(start) && new Date(start).toISOString() === stamp) return start;
}

function calendarItems(ics: string, requireStart = false): CalendarItem[] {
  if (ics.length > 2_000_000) throw new LinkingError("Select fewer Calendar events and try again.");
  const lines = ics
    .replace(/^\uFEFF/, "")
    .replace(/(?:\r\n?|\n)[ \t]/g, "")
    .split(/\r\n?|\n/);
  const events: CalendarItem[] = [];
  let fields: Map<string, string> | undefined;
  let depth = 0;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) {
      if (fields) throw new LinkingError("Could not read the selected Calendar events.");
      fields = new Map();
      depth = 0;
    } else if (/^END:VEVENT$/i.test(line)) {
      if (depth !== 0) throw new LinkingError("Could not read the selected Calendar events.");
      const id = fields?.get("UID") || "";
      if (!validEventId(id)) {
        throw new LinkingError("The selected event has no usable Calendar ID.");
      }
      if (requireStart && !fields?.get("DTSTART")) throw new LinkingError("Calendar returned no event start date.");
      const start = calendarStart(fields?.get("DTSTART"));
      // The first date of an entire series does not identify a selected occurrence.
      const resolveUid =
        !fields?.has("series") &&
        (!fields?.has("RECURRENCE-ID") ||
          (start !== undefined && start === calendarStart(fields.get("RECURRENCE-ID"))));
      events.push({ id, title: fields?.get("SUMMARY")?.trim() || "Untitled Event", start, resolveUid });
      fields = undefined;
    } else if (fields) {
      if (/^BEGIN:/i.test(line)) depth++;
      else if (/^END:/i.test(line)) depth--;
      else if (!depth && /^(RRULE|RDATE)[:;]/i.test(line)) fields.set("series", "true");
      else if (!depth) {
        const field = calendarField(line);
        if (!field) continue;
        if (fields.has(field.name)) throw new LinkingError("Could not read the selected Calendar events.");
        fields.set(field.name, field.value);
      }
    }
  }
  if (fields) throw new LinkingError("Could not read the selected Calendar events.");
  return events;
}

async function calendarSelection(includeTitle: boolean, exportFile = false): Promise<CalendarClipboard[]> {
  const copied = await readWindow<
    CalendarClipboard[] | "timeout" | "cancelled" | "interrupted" | "clipboard" | "silent"
  >(
    calendarBundle,
    String.raw`const exportFile = ${exportFile};
     ${calendarSummary}
     ${exportFile ? snapshotScript : ""}
     const menuBar = attribute(app, "AXMenuBar");
     if (!menuBar) return null;
     const pending = children(menuBar);
     let copyItem = null;
     for (let count = 0; pending.length && count < 400; count++) {
       const node = pending.shift();
       if (text(node, "AXMenuItemCmdChar").toLowerCase() === "c" &&
           Number(ObjC.unwrap(attribute(node, "AXMenuItemCmdModifiers"))) === 0) {
         copyItem = node;
         break;
       }
       pending.push(...children(node));
     }
     if (!copyItem) return null;
     // Calendar can briefly disable Copy while focus returns from the launcher.
     for (let attempt = 0; !ObjC.unwrap(attribute(copyItem, "AXEnabled")); attempt++) {
       if (attempt === 5) return null;
       delay(0.06);
     }
     const confirmationSeconds = 30;
     let started = 0;
     let sawDialog = false;
     let clipboardChanged = false;
     function waitForCopy(board, before) {
       // Some Calendar versions return from AXPress before the confirmation sheet closes.
       const returned = Date.now();
       let lastSignal = 0;
       while (board.changeCount === before && Date.now() - started < confirmationSeconds * 1000) {
         if (Date.now() - returned >= 1200) {
           const sheets = attribute(window, "AXSheets");
           const focused = attribute(app, "AXFocusedWindow");
           const modal = focused && attribute(focused, "AXModal");
           const sheet = focused && text(focused, "AXRole") === "AXSheet";
           if (!(sheets && Number(sheets.count)) && !(modal && ObjC.unwrap(modal)) && !sheet) {
             if (sawDialog) delay(0.15);
             break;
           }
           sawDialog = true;
           if (Date.now() - lastSignal >= 1000) {
             console.log("${calendarDialogSignal}");
             lastSignal = Date.now();
           }
         }
         delay(sawDialog ? 0.1 : 0.04);
       }
       clipboardChanged = board.changeCount !== before;
     }
     const copied = withTemporaryClipboard(() => {
       started = Date.now();
       // Only a visible confirmation sheet warrants a long wait.
       return press(copyItem, 0.4);
     }, board => {
       // Reading the board as a single string can concatenate URLs from different events.
       const items = board.pasteboardItems;
       const delayed = sawDialog || Date.now() - started >= 1200;
       const types = ["com.apple.calendar.ics", "com.apple.ical.ics", "com.apple.ical.ics.event", "public.calendar-event", "text/calendar"];
       if (exportFile) types.push("com.apple.calendar.pasteboard.event");
       const result = [];
       for (let i = 0; i < items.count; i++) {
         const item = items.objectAtIndex(i);
         let ics = "";
         for (const type of types) {
           const value = ObjC.unwrap(item.stringForType($(type)));
           if (value && /^begin:vevent\s*$/im.test(value.replace(/^\uFEFF/, ""))) {
             // Prefer a complete calendar with its time zone over an isolated event.
             if (!exportFile || /^BEGIN:VCALENDAR\s*$/im.test(value.trim())) {
               ics = value;
               break;
             }
             if (!ics) ics = value;
           }
         }
         let url = "";
         for (const type of ["public.url", "com.apple.calendar.pasteboard.event"]) {
           const value = (ObjC.unwrap(item.stringForType($(type))) || "").trim();
           if (/^ical:\/\/ekevent\//i.test(value)) {
             url = value;
             break;
           }
         }
         const summary = !ics && (!url || ${includeTitle}) ? schedule(item) : null;
         if (delayed && !ics && !url && !summary) return null;
         result.push({ ics, url, summary });
       }
       return result;
     }, waitForCopy);
     if (!copied && clipboardChanged) return "interrupted";
     if (!copied && !started) return "clipboard";
     if (!copied && started && Date.now() - started >= confirmationSeconds * 1000) return "timeout";
     if (!copied && sawDialog) return "cancelled";
     if (!copied) return "silent";
     if (exportFile && copied.length !== 1) return copied;
     return copied.map(({ ics, url, summary }) => {
       if (exportFile && !ics && url) {
         const event = snapshotAtUrl(url);
         if (event !== undefined) return { ics, url, event };
       }
       if (summary && (!url || exportFile)) return { ics, url, event: resolveSchedule(summary) };
       return { ics, url, title: summary?.title };
     });`,
  );
  if (copied === "timeout") throw new LinkingError("Calendar timed out. Choose Copy This Event within 30 seconds.");
  if (copied === "cancelled")
    throw new LinkingError("Calendar did not finish copying. Check for a confirmation dialog.");
  if (copied === "interrupted") throw new LinkingError("Clipboard changed while waiting for Calendar. Try again.");
  if (copied === "clipboard")
    throw new LinkingError("Clipmark could not save the clipboard. Copy plain text and retry.");
  if (copied === "silent") throw new LinkingError("Calendar did not copy the event. Check Edit > Copy and retry.");
  if (!copied?.length) throw new LinkingError("Select an event in Calendar and check that Edit > Copy is enabled.");
  return copied;
}

export async function captureCalendarFile(): Promise<{ title: string; ics: string }> {
  const copied = await calendarSelection(true, true);
  if (copied.length !== 1) throw new LinkingError("Select one event in Calendar to save a file.");
  const { ics, event } = copied[0];
  if (ics) {
    const items = calendarItems(ics, true);
    // Keep a series and its detached occurrences together when Calendar supplies both.
    if (new Set(items.map((item) => item.id)).size !== 1) {
      throw new LinkingError("Select one event in Calendar to save a file.");
    }
    return { title: items[0].title, ics: calendarSource(ics) };
  }
  if (!event?.snapshot || !validEventId(event.id)) {
    throw new LinkingError("Calendar could not identify one event. Select an event and check Calendar access.");
  }
  const title = event.title || "Untitled Event";
  return { title, ics: calendarSnapshot(event.id, title, event.snapshot) };
}

export async function calendarLinks(includeTitle = true): Promise<Link[]> {
  const copied = await calendarSelection(includeTitle);
  const items = copied.flatMap(clipboardEvents);
  const pending = items.filter((item) => !item.nativeUrl && item.resolveUid);
  if (pending.length) await resolveEventIds(pending);
  return items.map(({ id, title, nativeUrl, resolveUid }) => {
    const link: Link = { kind: "item", app: "Calendar", title, url: nativeUrl || linkingUrl({ kind: "event", id }) };
    if (!nativeUrl) link.raycastUrl = link.url;
    else if (resolveUid && !/^ical:\/\/ekevent\/[^/]+\//i.test(nativeUrl))
      link.raycastUrl = linkingUrl({ kind: "event", id });
    return link;
  });
}

function clipboardEvents({ ics, url, title, event }: CalendarClipboard): CalendarItem[] {
  if (event === null || (event && !validEventId(event.id))) {
    throw new LinkingError("Calendar could not match the title and time to one event.");
  }
  const events = event ? [event] : calendarItems(ics);
  const nativeUrl = calendarEventUrl(event?.nativeUrl || url);
  if (!events.length && nativeUrl) return [{ id: "", title: title || "Calendar Event", nativeUrl }];
  if (!events.length) throw new LinkingError("Calendar returned no event data. Select an event, not text.");
  if (events.length === 1) events[0].nativeUrl = nativeUrl;
  return events;
}

// Batch only UIDs and absolute times. A UID alone can identify a single event, but never a specific occurrence.
async function resolveEventIds(items: CalendarItem[]) {
  try {
    const result = await runOSA(
      "JavaScript",
      `${eventKit}
      function run(argv) {
        const store = eventStore();
        if (!store) return "[]";
        return JSON.stringify(JSON.parse(argv[1]).map(({ id, start }) => {
          const events = start === undefined
            ? store.calendarItemsWithExternalIdentifier(id)
            : eventsBetween(store, start, start + 1000);
          let found;
          for (let i = 0; i < events.count; i++) {
            const event = events.objectAtIndex(i);
            if (start === undefined && !event.isKindOfClass($.EKEvent)) continue;
            if (ObjC.unwrap(event.calendarItemExternalIdentifier) !== id) continue;
            if (start !== undefined && Number(event.startDate.timeIntervalSince1970) * 1000 !== start) continue;
            if (found) return null;
            found = nativeEvent(event, start);
            if (!found) return null;
          }
          return found;
        }));
      }`,
      calendarBundle,
      JSON.stringify(items.map(({ id, start }) => ({ id, start }))),
    );
    const matches: ({ nativeUrl: string } | null)[] = JSON.parse(result);
    for (const [i, match] of matches.entries()) {
      if (!match?.nativeUrl) continue;
      items[i].nativeUrl = calendarEventUrl(match.nativeUrl);
    }
  } catch {
    // Calendar can still open the original UID when EventKit is unavailable.
  }
}

async function openCalendarEvent(id: string) {
  const status = await runOSA(
    "JavaScript",
    `function run(argv) {
      const app = Application(argv[0]);
      app.activate();
      const found = [];
      for (const calendar of app.calendars()) {
        const matches = calendar.events.whose({ uid: argv[1] })();
        for (const event of matches) found.push(event);
        if (found.length > 1) return "ambiguous";
      }
      if (!found.length) return "missing";
      app.show(found[0]);
      return "opened";
    }`,
    calendarBundle,
    id,
  );
  if (status === "ambiguous")
    throw new LinkingError("This event appears in more than one calendar. Open it in Calendar.");
  if (status !== "opened") throw new LinkingError("Event not found. Check the Calendar account and sync.");
}

function validEventId(id: unknown): id is string {
  return typeof id === "string" && id.trim().length > 0 && id.length <= 2048 && !/\p{Cc}/u.test(id);
}

export async function openOrganizerItem(context: unknown): Promise<void> {
  if (!context || typeof context !== "object") throw new LinkingError("Open a note or event link created by Clipmark.");
  const { kind, id } = context as { kind?: unknown; id?: unknown };
  if (kind === "note") return openNote(id);
  if (kind === "event" && validEventId(id)) {
    return openCalendarEvent(id);
  }
  throw new LinkingError("Open a note or event link created by Clipmark.");
}
