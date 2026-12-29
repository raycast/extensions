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

/** "Release #Acme ~2h": the client needs a letter in it, so "#1 priority" stays a title. */
function takeTracking(text: string): TitleParts {
  let client: string | undefined;
  let minutes: number | undefined;

  const rest = text
    .replace(/(^|\s)#([\p{L}\d][\p{L}\d.\-_/]*)(?=\s|$)/gu, (whole, lead: string, name: string) => {
      if (client !== undefined || !/\p{L}/u.test(name)) return whole;
      client = name;
      return lead;
    })
    .replace(/(^|\s)~(\S+)(?=\s|$)/g, (whole, lead: string, duration: string) => {
      const parsed = parseDuration(duration);
      if (minutes !== undefined || !parsed) return whole;
      minutes = parsed;
      return lead;
    });

  if (client === undefined && minutes === undefined) return { title: text };

  // A title that was nothing but the client and time keeps what was typed.
  return { title: rest.replace(/\s{2,}/g, " ").trim() || text, client, spent_minutes: minutes };
}

/** "Call the dentist at 16.00", "@14", "at 4pm" at the end. "at 5" stays a title: it could be morning or evening. */
function takeReminder(text: string): { title: string; reminder_time?: string } {
  const match = text.match(/\s(@|at\s+)(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)?$/i);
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
    title: text.slice(0, match.index).trimEnd(),
    reminder_time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

/** Split a typed title into the fields Aikoa stores. What is not read stays in the title. */
export function parseTitle(text: string, read: { tracking: boolean; reminder: boolean }): TitleParts {
  const tracked = read.tracking ? takeTracking(text) : { title: text };
  return read.reminder ? { ...tracked, ...takeReminder(tracked.title) } : tracked;
}

/** "45m", "2h", "1h 30m" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}h` : "", rest ? `${rest}m` : ""].filter(Boolean).join(" ");
}
