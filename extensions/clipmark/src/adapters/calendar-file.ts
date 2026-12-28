import { LinkingError } from "../link";

export type CalendarSnapshot = {
  start: number;
  end: number;
  allDay?: boolean;
  location?: string;
  notes?: string;
  url?: string;
  organizer?: string;
  attendees: string[];
};

// Calendar may provide only a native event URL or a schedule. Read details only for a file export.
export const snapshotScript = String.raw`
  function participant(person) {
    if (person && !person.isNil() && person.URL && !person.URL.isNil()) return ObjC.unwrap(person.URL.absoluteString);
  }

  function snapshot(event) {
    const attendees = [];
    const people = event.attendees;
    if (people && !people.isNil()) {
      for (let i = 0; i < people.count; i++) {
        const address = participant(people.objectAtIndex(i));
        if (address) attendees.push(address);
      }
    }
    const url = event.URL;
    return {
      id: ObjC.unwrap(event.calendarItemExternalIdentifier) || ObjC.unwrap(event.calendarItemIdentifier),
      title: ObjC.unwrap(event.title),
      snapshot: {
        start: Number(event.startDate.timeIntervalSince1970) * 1000,
        end: Number(event.endDate.timeIntervalSince1970) * 1000,
        allDay: !!event.isAllDay,
        location: ObjC.unwrap(event.location),
        notes: ObjC.unwrap(event.notes),
        url: url && !url.isNil() ? ObjC.unwrap(url.absoluteString) : undefined,
        organizer: participant(event.organizer),
        attendees
      }
    };
  }

  function snapshotAtUrl(url) {
    const match = /^ical:\/\/ekevent\/(?:(\d{8}T\d{6}Z)\/)?([^/?#]+)(?:\?[^#]*)?$/i.exec(url);
    if (!match) return null;
    const store = eventStore();
    if (!store) return;
    const id = decodeURIComponent(match[2]);
    if (!match[1]) {
      const event = store.calendarItemWithIdentifier(id);
      if (!event || event.isNil() || !event.isKindOfClass($.EKEvent) ||
          ObjC.unwrap(event.calendarItemIdentifier) !== id || event.hasRecurrenceRules) return null;
      return snapshot(event);
    }
    const start = Date.parse(match[1].replace(/^(....)(..)(..)T(..)(..)(..)Z$/, "$1-$2-$3T$4:$5:$6Z"));
    if (!Number.isFinite(start)) return null;
    const events = eventsBetween(store, start, start + 1000);
    let found = null;
    for (let i = 0; i < events.count; i++) {
      const event = events.objectAtIndex(i);
      if (ObjC.unwrap(event.calendarItemIdentifier) !== id ||
          Number(event.startDate.timeIntervalSince1970) * 1000 !== start) continue;
      if (found) return null;
      found = event;
    }
    return found && snapshot(found);
  }`;

function wrapCalendar(event: string) {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Clipmark//EN", event, "END:VCALENDAR", ""].join("\r\n");
}

function timestamp(date: Date) {
  return date.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
}

export function calendarSource(source: string) {
  const data = source.trim().replace(/\r\n?|\n/g, "\r\n");
  if (/^BEGIN:VCALENDAR\r\n/i.test(data) && /\r\nEND:VCALENDAR$/i.test(data)) return data + "\r\n";
  if (!/^BEGIN:VEVENT\r\n/i.test(data) || !/\r\nEND:VEVENT$/i.test(data)) {
    throw new LinkingError("Calendar returned incomplete iCalendar data.");
  }
  return wrapCalendar(
    /^DTSTAMP[:;]/im.test(data)
      ? data
      : data.replace(/^BEGIN:VEVENT/i, "BEGIN:VEVENT\r\nDTSTAMP:" + timestamp(new Date())),
  );
}

function escapeText(value: string) {
  return value
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/\p{Cc}/gu, " ");
}

// RFC 5545 folds lines at 75 bytes, including the space that starts a continuation.
function fold(line: string) {
  let result = "";
  let length = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (length + bytes > 75) {
      result += "\r\n ";
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
}

export function calendarSnapshot(id: string, title: string, details: CalendarSnapshot) {
  const start = new Date(details.start);
  const end = new Date(details.end);
  if (!Number.isFinite(details.start) || !Number.isFinite(details.end) || end < start) {
    throw new LinkingError("Calendar returned invalid event dates.");
  }
  function dateValue(date: Date) {
    if (!details.allDay) return ":" + timestamp(date);
    const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return ";VALUE=DATE:" + timestamp(localDate).slice(0, 8);
  }
  const lines = [
    "BEGIN:VEVENT",
    "UID:" + escapeText(id),
    "DTSTAMP:" + timestamp(new Date()),
    "DTSTART" + dateValue(start),
    "SUMMARY:" + escapeText(title),
  ];
  if (end > start) lines.push("DTEND" + dateValue(end));
  if (details.location) lines.push("LOCATION:" + escapeText(details.location));
  if (details.notes) lines.push("DESCRIPTION:" + escapeText(details.notes));
  if (details.url && /^https?:\/\/[^\s\p{Cc}]+$/iu.test(details.url)) lines.push("URL:" + details.url);
  if (details.organizer && /^mailto:[^\s\p{Cc}]+$/iu.test(details.organizer))
    lines.push("ORGANIZER:" + details.organizer);
  for (const address of details.attendees) {
    if (/^mailto:[^\s\p{Cc}]+$/iu.test(address)) lines.push("ATTENDEE:" + address);
  }
  lines.push("END:VEVENT");
  return wrapCalendar(lines.map(fold).join("\r\n"));
}
