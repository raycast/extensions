import * as chrono from "chrono-node";

/**
 * One-line event parser for CalNav's create mode. Pure: no Raycast imports, so it can be tested
 * with plain Node. Step 1 has no invitees, so "with …" stays in the title.
 *
 * Order (each step removes what it matched): slash token → duration → date/time → location → title.
 */

export interface ParsedEvent {
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  /** Raw `/token` (lowercased, without the slash); resolved against calendars by the caller. */
  calendarToken?: string;
  location?: string;
  warnings: string[];
}

export interface ParseOptions {
  /** Reference "now": relative words (tomorrow, Fri, in 2 weeks) count from here. */
  now?: Date;
  /** The day selected in the navigator: used when the text has a time but no date. */
  day?: Date;
  defaultMinutes?: number;
}

const SLASH = /(?:^|\s)\/([\w-]+)(?=\s|$)/g;
const DURATION = /\bfor\s+(\d+(?:\.\d+)?)\s*(h|hrs?|hours?|m|mins?|minutes?)\b/i;
/** "4p", "9a", "12:30p": chrono only knows these with their m. Not inside "B4p" or "3pack". */
const SHORT_MERIDIEM = /(?<![\w.:/#$])((?:1[0-2]|0?[1-9])(?::[0-5]\d)?)([ap])(?!\w)/gi;
// Numbers beside a date. Chrono takes "Nov 18 10" for 2010 and "10:30 Nov 18" for Nov 30, 2018, so the text is
// put in a form it reads right before it sees it.
const HOUR = "(?:2[0-3]|1\\d|0?\\d)(?::[0-5]\\d)?";
/** An hour or a range of them, with no am or pm: "10", "3-4", "10-10:30". Not "2.5", "3/4", "10th" or "5%". */
const BARE_TIME = `${HOUR}(?:\\s?-\\s?${HOUR})?(?![\\w:/%-]|\\.\\d)`;
const MONTH =
  "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b\\.?";
const MONTH_DAY = `\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?![\\w:])`;
const TIME = `${HOUR}(?:\\s?[ap]m)?(?:\\s?-\\s?${HOUR})?(?:\\s?[ap]m)?(?![\\w:/%-]|\\.\\d)`;
/** "Nov 18 10-10:30", "Nov 18 10-11am" */
const TIME_AFTER_DATE = new RegExp(`(${MONTH_DAY}),?\\s+(?=${TIME})`, "gi");
/** "18 Nov 10-11am": with the day first, only a time that says am or pm or has a colon */
const TIME_AFTER_DAY_FIRST = new RegExp(
  `(\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH})\\s+(?=${TIME})(?=[\\d\\s-]*(?::|[ap]m))`,
  "gi",
);
/** "10-10:30 Nov 18", "at 3 Nov 18", "3pm-4 Nov 18": a time by its colon, "at" or am/pm. Not before "Nov 18-20". */
const TIME_BEFORE_DATE = new RegExp(
  `(?<![\\w:/.-])(at\\s+)?(${HOUR}(?:[ap]m)?\\s?-\\s?)?(${HOUR})\\s+(${MONTH_DAY}(?:,?\\s+\\d{4}\\b)?)(?!\\s?-)`,
  "gi",
);
/**
 * "Chapters 3-4 Nov 18": not a time, so a mark keeps chrono from reading "4 Nov 18". Not for a date with the
 * day first: "18 Nov 3", "18 Nov 10am", "18 Nov 10-11am".
 */
const NUMBER_BEFORE_DATE = new RegExp(
  `(?<![\\w:/.-]|\\bat\\s)(\\d{1,2}(?:-\\d{1,2})?)\\s+(?=\\b${MONTH}\\s+\\d{2}(?:st|nd|rd|th)?(?![\\w:/%])(?!(?:\\s?-\\s?\\d{1,2})?(?::|\\s?[ap]m)))`,
  "gi",
);
// Times with no colon: one or two digits are the hour, three or four the hour and then two for the minutes.
/** "130", "1030", "0930". Not "075" or "1290". */
const DIGITS = "(?:2[0-3]|[01]\\d|[1-9])[0-5]\\d";
const NUMBER_START = "(?<![\\w.,:/#$€£+-])";
const NUMBER_END = "(?![\\w:/%-]|[.,]\\d)";
/** On its own, 2027 is a year */
const NOT_A_YEAR = "(?!20\\d\\d(?!\\d))";
const DATE_WORD = `(?:today|tonight|tomorrow|(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|${MONTH_DAY}(?:,?\\s+20\\d\\d)?|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH})`;
/** "10-1030", "130-2pm" */
const DIGITS_RANGE = new RegExp(
  `${NUMBER_START}(${HOUR}|${DIGITS})(\\s?[ap]m|[ap])?(\\s?-\\s?)(${HOUR}|${DIGITS})(\\s?[ap]m|[ap])?${NUMBER_END}`,
  "gi",
);
/** "130pm", "1030a" */
const DIGITS_MERIDIEM = new RegExp(`${NUMBER_START}(${DIGITS})(?=(?:\\s?[ap]m|[ap])(?!\\w))`, "gi");
/** "Nov 18 1030", "Fri 130" */
const DIGITS_AFTER_DATE = new RegExp(`(?<!\\w)(${DATE_WORD},?\\s+)${NOT_A_YEAR}(${DIGITS})${NUMBER_END}`, "gi");
/** "in 2 weeks 1030": what's left after a date chrono found */
const LEADING_DIGITS = new RegExp(`^(,?\\s+)${NOT_A_YEAR}(${DIGITS})${NUMBER_END}`);
/** "at 130", "from 1030", unless it goes on like an address: "at 130 Main St" */
const DIGITS_AFTER_AT = new RegExp(
  `(\\b(?:at|from(?!\\s+(?:19|20)\\d\\d))\\s+)(${DIGITS})(?=\\s*(?:$|,|-)|\\s+(?:at|on|with|to|until|next|this|${DATE_WORD})(?!\\w))`,
  "gi",
);
const ENDS_IN_DATE = new RegExp(`(?<!\\w)${DATE_WORD},?\\s+$`, "i");
const ENDS_IN_MONTH = new RegExp(`\\b${MONTH}\\s+$`, "i");
const withColon = (time: string) => time.replace(/^(\d{1,2})(\d{2})$/, "$1:$2");

/** `text` with a colon in the times that have none: "10-1030" → "10-10:30" */
const addColons = (text: string) =>
  text
    .replace(DIGITS_RANGE, (whole, from: string, am = "", dash: string, to: string, pm = "", at: number) => {
      const before = text.slice(0, at);
      if (!ENDS_IN_DATE.test(before)) {
        if (ENDS_IN_MONTH.test(before)) return whole; // "Nov 18-130" starts with a day
        // With no date or am/pm to go by, "2026-2027" is years and "555-0134" a phone number: a time that
        // people type ends in 0 or 5
        const other = (n: string) => /^(?:19|20)\d\d$|^\d+[1-46-9]$/.test(n) && n.length > 2;
        if (!am && !pm && (other(from) || other(to))) return whole;
      }
      return withColon(from) + am + dash + withColon(to) + pm;
    })
    .replace(DIGITS_MERIDIEM, withColon)
    .replace(DIGITS_AFTER_DATE, (_m, date: string, time: string) => date + withColon(time))
    .replace(DIGITS_AFTER_AT, (_m, at: string, time: string) => at + withColon(time));

const MARK = "\uE000";
/** "tomorrow 3-4" */
const LEADING_TIME = new RegExp(`^,?\\s+(?=${BARE_TIME})`);

/** `text` with the numbers beside its dates in a form chrono reads as times, or leaves alone */
const timesBesideDates = (text: string) =>
  text
    .replace(TIME_BEFORE_DATE, (whole, at = "", from = "", to: string, date: string) =>
      at || /:|m/i.test(from + to) ? `${date} at ${from}${to}` : whole,
    )
    .replace(NUMBER_BEFORE_DATE, `$1 ${MARK} `)
    .replace(TIME_AFTER_DAY_FIRST, "$1 at ")
    .replace(TIME_AFTER_DATE, "$1 at ");

const AT = /\bat\s+(.+)$/i;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const onDay = (day: Date, time: Date) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes());
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
/** `start` in the half of the day that makes the range to `end` shortest: "6-7am", "11-12pm", "10-1pm" */
function nearestBefore(end: Date, start: Date): Date {
  const morning = minutesOf(start) % 720;
  const length = (from: number) => (minutesOf(end) - from + 1440) % 1440 || 1440;
  const best = length(morning) < length(morning + 720) ? morning : morning + 720;
  return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, best);
}

export function parseQuickEvent(input: string, opts: ParseOptions = {}): ParsedEvent {
  const now = opts.now ?? new Date();
  const day = startOfDay(opts.day ?? now);
  const defaultMinutes = opts.defaultMinutes ?? 30;
  const warnings: string[] = [];
  let text = squash(input.replace(/[–—]/g, "-"));

  // 1. Slash token: the calendar. Only the first counts.
  let calendarToken: string | undefined;
  text = text.replace(SLASH, (_m, tok: string) => {
    if (calendarToken) warnings.push(`Ignored extra calendar /${tok}`);
    else calendarToken = tok.toLowerCase();
    return " ";
  });

  // 2. Duration, before chrono (which would read "for 45" as a time).
  let durationMin: number | undefined;
  text = text.replace(DURATION, (_m, n: string, unit: string) => {
    durationMin = Math.round(parseFloat(n) * (unit.toLowerCase().startsWith("h") ? 60 : 1));
    return " ";
  });

  // 3. Date and time
  let start: Date;
  let end: Date | undefined;
  let allDay: boolean;
  text = addColons(text);
  text = text.replace(SHORT_MERIDIEM, "$1$2m");
  text = timesBesideDates(text);
  let [hit] = chrono.parse(text, now, { forwardDate: true });
  // "tomorrow 3-4": chrono leaves the number behind, so say it's a time and read it again
  if (hit && !hit.end && !hit.start.isCertain("hour")) {
    const dateEnd = hit.index + hit.text.length;
    const after = text.slice(dateEnd).replace(LEADING_DIGITS, (_m, gap: string, time: string) => gap + withColon(time));
    if (LEADING_TIME.test(after)) {
      text = text.slice(0, dateEnd) + after.replace(LEADING_TIME, " at ");
      [hit] = chrono.parse(text, now, { forwardDate: true });
    }
  }
  if (hit) {
    text = text.slice(0, hit.index) + " " + text.slice(hit.index + hit.text.length);
    const s = hit.start;
    const hasDate = s.isCertain("day") || s.isCertain("weekday") || s.isCertain("month");
    allDay = !s.isCertain("hour");
    let startDate = s.date();
    // A bare time ("9:30", "3pm") goes on the day selected in the navigator, even if it's passed
    if (!hasDate) startDate = allDay ? day : onDay(day, startDate);
    const endHasMeridiem = hit.end?.isCertain("meridiem") ?? false;
    if (!allDay && !s.isCertain("meridiem")) {
      if (hit.end && endHasMeridiem) {
        startDate = nearestBefore(hit.end.date(), startDate);
      } else if (startDate.getHours() >= 1 && startDate.getHours() <= 6) {
        // "at 3" with no am/pm: 1–6 o'clock means afternoon
        startDate = new Date(startDate.getTime() + 12 * 3600_000);
      }
    }
    start = allDay ? startOfDay(startDate) : startDate;
    if (hit.end) {
      let endDate = hit.end.date();
      if (!allDay) {
        endDate = onDay(start, endDate);
        // "12:30-1:30": chrono reads the end as 1:30 AM. An end that says am or pm is only ever the next day's.
        const step = endHasMeridiem ? 24 : 12;
        while (endDate <= start) endDate = new Date(endDate.getTime() + step * 3600_000);
      } else {
        endDate = startOfDay(endDate);
      }
      end = endDate;
    }
  } else {
    allDay = true;
    start = day;
    warnings.push("No date or time found, so it's all-day on the selected day");
  }
  if (allDay) {
    if (durationMin) warnings.push("Duration ignored for an all-day event");
    if (!end || end < start) end = start;
  } else if (!end) {
    end = new Date(start.getTime() + (durationMin ?? defaultMinutes) * 60_000);
  } else if (durationMin) {
    warnings.push("Both a time range and a duration: using the range");
  }
  text = squash(text.split(MARK).join(" "));

  // 4. Location: "at …" to the end
  let location: string | undefined;
  text = text.replace(AT, (_m, loc: string) => {
    location = squash(loc);
    return " ";
  });

  // 5. Title: whatever is left
  const title = squash(text)
    .replace(/[\s,-]+$/, "")
    .replace(/^[\s,-]+/, "");
  if (!title) warnings.push("No title yet");

  return { title, start, end: end as Date, allDay, calendarToken, location, warnings };
}

/** "Home" → "home", "Book Club: Ana & José" → "book-club-ana-jose" */
export function slugify(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
