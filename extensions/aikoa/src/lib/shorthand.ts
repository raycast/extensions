export type TitleParts = {
  title: string;
  client?: string;
  spent_minutes?: number;
  reminder_time?: string;
};

// The rules below are Aikoa's own (useTaskTracking.ts and useReminderPush.js in the web app), copied because
// the Store builds this folder alone. tests/raycast/shorthand.test.ts in the Aikoa repo checks they still agree.

/** "90m", "1.5h", "1,5", "1h30", "1:30" as minutes; a bare number is hours. Undefined when it is not a duration. */
function parseDuration(text: string): number | undefined {
  const value = text.toLowerCase().replace(",", ".");

  let match = value.match(/^(\d+(?:\.\d+)?)(h|t)?$/);
  if (match) return Math.round(parseFloat(match[1]) * 60);

  match = value.match(/^(\d+)(m|min)$/);
  if (match) return parseInt(match[1], 10);

  match = value.match(/^(\d+)(?:h|t)(\d{1,2})(?:m|min)?$/) ?? value.match(/^(\d+):([0-5]\d)$/);
  if (match) return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);

  return undefined;
}

/** Which kinds of shorthand to take out of the title. The rest is left in it as typed. */
export type ReadShorthand = { client: boolean; time: boolean; reminder: boolean };

/** "#Acme" as "Acme". It needs a letter, so the "#1" in "#1 priority" is no client. */
function clientIn(word: string): string | undefined {
  return /^#[\p{L}\d][\p{L}\d.\-_/]*$/u.test(word) && /\p{L}/u.test(word) ? word.slice(1) : undefined;
}

/** "~2h" as 120. No time, or none at all, is not a duration. */
function minutesIn(word: string): number | undefined {
  return word.startsWith("~") ? parseDuration(word.slice(1)) || undefined : undefined;
}

function takeTracking(text: string, read: ReadShorthand): TitleParts {
  let client: string | undefined;
  let minutes: number | undefined;

  const rest = text.replace(/(^|\s)([#~]\S+)(?=\s|$)/g, (whole, lead: string, word: string) => {
    const name = read.client && client === undefined ? clientIn(word) : undefined;
    const duration = read.time && minutes === undefined ? minutesIn(word) : undefined;
    if (name === undefined && duration === undefined) return whole;
    client ??= name;
    minutes ??= duration;
    return lead;
  });

  if (client === undefined && minutes === undefined) return { title: text };

  // A title that was nothing but the client and time keeps what was typed.
  return { title: rest.replace(/\s{2,}/g, " ").trim() || text, client, spent_minutes: minutes };
}

/** Where the title ends when the client and time that were left in it are not counted: "Call at 16:00| #Acme". */
function endBeforeLeftShorthand(text: string, read: ReadShorthand): number {
  let end = text.length;
  for (;;) {
    const last = text.slice(0, end).match(/\s+(\S+)$/);
    const left = last && ((!read.client && clientIn(last[1])) || (!read.time && minutesIn(last[1])));
    if (!left) return end;
    end = last.index!;
  }
}

/** "Call the dentist at 16.00", "@14", "at 4pm" at the end. "at 5" stays a title: it could be morning or evening. */
function takeReminder(text: string, read: ReadShorthand): { title: string; reminder_time?: string } {
  const end = endBeforeLeftShorthand(text, read);
  const match = text.slice(0, end).match(/\s(@|at\s+)(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)?$/i);
  if (!match) return { title: text };

  const [, prefix, hourText, minuteText, meridiem] = match;
  let hour = Number(hourText);
  const minute = Number(minuteText ?? 0);

  if (minute > 59) return { title: text };

  if (meridiem) {
    if (hour < 1 || hour > 12) return { title: text };
    hour = (hour % 12) + (meridiem.toLowerCase() === "pm" ? 12 : 0);
  } else if (hour > 23 || (prefix !== "@" && minuteText === undefined && hour < 13)) {
    return { title: text };
  }

  return {
    title: text.slice(0, match.index).trimEnd() + text.slice(end),
    reminder_time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

/** Split a typed title into the fields Aikoa stores. What is not read stays in the title. */
export function parseTitle(text: string, read: ReadShorthand): TitleParts {
  const tracked = takeTracking(text, read);
  return read.reminder ? { ...tracked, ...takeReminder(tracked.title, read) } : tracked;
}

/** "45m", "2h", "1h 30m" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}h` : "", rest ? `${rest}m` : ""].filter(Boolean).join(" ");
}
