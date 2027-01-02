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
  /** Has times, and the text gave the end a later day of its own. Not for "10pm-1am". */
  multiDay: boolean;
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
/** "9:15 to 10:30 Nov 18", "9 to 10 Nov 18", "4pm to 12am Nov 18" */
const RANGE_BEFORE_DATE = new RegExp(
  `(?<![\\w:/.-])(?:at\\s+)?(${HOUR}(?:\\s?[ap]m)?\\s+(?:to|until|till)\\s+${HOUR}(?:\\s?[ap]m)?)\\s+(${MONTH_DAY}(?:,?\\s+\\d{4}\\b)?)(?!\\s?(?:-|[ap]\\.?m))`,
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
/** What goes before a date moved to after `before`, so chrono doesn't read "Call 555-0134 Nov 18" as the year 134 */
const apartFrom = (before: string) => (/\d\s*$/.test(before) ? `${MARK} ` : "");
/** "tomorrow 3-4" */
const LEADING_TIME = new RegExp(`^,?\\s+(?=${BARE_TIME})`);

/** `text` with the numbers beside its dates in a form chrono reads as times, or leaves alone */
const timesBesideDates = (text: string) =>
  text
    // Not "Nov 18 9am to 5pm Nov 20", where the start has a day already, or "Nov 18 to 20 Nov 25"
    .replace(RANGE_BEFORE_DATE, (whole, range: string, date: string, at: number) => {
      const before = text.slice(0, at);
      return ENDS_IN_DATE.test(before) || ENDS_IN_MONTH.test(before)
        ? whole
        : `${apartFrom(before)}${date} at ${range}`;
    })
    .replace(TIME_BEFORE_DATE, (whole, at = "", from = "", to: string, date: string) =>
      at || /:|m/i.test(from + to) ? `${date} at ${from}${to}` : whole,
    )
    .replace(NUMBER_BEFORE_DATE, `$1 ${MARK} `)
    .replace(TIME_AFTER_DAY_FIRST, "$1 at ")
    .replace(TIME_AFTER_DATE, "$1 at ");

/** "Fri 9am to Sun 5": the 5, when it's a time and not a range */
const LEADING_HOUR = new RegExp(`^,?\\s+(?=${HOUR}(?![\\w:/%-]|\\s-|\\.\\d))`);
/** What chrono takes for a range */
const RANGE_WORD = "(?:-|\\b(?:to|until|till|through)\\b)";
const RANGE_WORDS = new RegExp(RANGE_WORD, "gi");
/**
 * "Fri 9am to Sun 5pm", "Nov 18-19 9am": the range's second half starts with a day. Not "10pm-1am tomorrow", or
 * "12pm to 1 Nov 1", where the 1 is a time.
 */
const ENDS_ON_A_DAY = new RegExp(
  `${RANGE_WORD}\\s*(?:(?:this|next)\\s+)?(?!\\d{1,2}\\s+${MONTH}\\s+\\d)${DATE_WORD}(?!\\w)|(?<!\\d(?:st|nd|rd|th)?\\s+)${MONTH_DAY}\\s*${RANGE_WORD}\\s*\\d{1,2}(?![\\w:])(?!\\s?[ap]m)`,
  "i",
);
/** "18 Nov 9am to 20 Nov 5pm": chrono takes "9am to 20" for hours, so the end's month goes first */
const DAY_FIRST_END = new RegExp(
  `(?<!\\w)(${DATE_WORD},?\\s+(?:at\\s+)?${HOUR}(?:\\s?[ap]m)?\\s*${RANGE_WORD}\\s*)(\\d{1,2}(?:st|nd|rd|th)?)\\s+(${MONTH})`,
  "gi",
);
// "Midnight" at the end of a range: chrono puts it at the start of a day and moves the range's start back to fit, into
// last week or last year. It reads "12am" right.
/** Two digits right after a month are its day, and so is one, but for "18 Nov 9" */
const NO_TIME = "(?![\\w:]|\\s?[ap]\\.?m)";
const NOT_A_DAY = `(?<!\\b${MONTH}\\s+(?=\\d\\d${NO_TIME})|(?<!\\d(?:st|nd|rd|th)?\\s+)\\b${MONTH}\\s+(?=\\d${NO_TIME}))(?!\\d{1,2}\\s+${MONTH})`;
/** The time a range starts at. Not the year in "Nov 18 2027 to". */
const RANGE_START = `(?<![\\w:/.,$#-])${NOT_A_DAY}(?!(?<=\\b${MONTH_DAY},?\\s+)20\\d\\d)(?:(?:${HOUR}|${DIGITS})(?:\\s?[ap]\\.?m\\.?|[ap])?|noon|midnight)`;
/** "4pm to midnight", "9am Fri to midnight", "9 to noon". Not "Drive to midnight". */
const WORD_AFTER_RANGE = new RegExp(
  `(${RANGE_START})(?:,?\\s+(?:on\\s+)?(${DATE_WORD}))?(\\s*${RANGE_WORD}\\s*)(midnight|noon)\\b`,
  "gi",
);
/** "midnight to 2am", "noon-1", "noon to 5 Nov 18". Not before a day: "noon to 20 Nov", "noon to 11/20". */
const WORD_BEFORE_RANGE = new RegExp(
  `\\b(midnight|noon)(?=\\s*${RANGE_WORD}\\s*\\d)(?!\\s*${RANGE_WORD}\\s*\\d{1,2}(?:/|(?:st|nd|rd|th)?\\s+${MONTH}(?!\\s+\\d{1,2}(?![\\w:]|\\s?[ap]\\.?m))))`,
  "gi",
);
const END_DAY = `(?:(?:this|next)\\s+)?${DATE_WORD}(?!\\w)`;
/** "9am to Sat midnight" */
const MIDNIGHT_ON_END_DAY = new RegExp(
  `(${RANGE_START}(?:,?\\s+(?:on\\s+)?${DATE_WORD})?\\s*${RANGE_WORD}\\s*${END_DAY}),?\\s+(?:at\\s+)?midnight\\b`,
  "i",
);
/** "Fri 9am to midnight Sat", "9am Fri to midnight Sat". Not "4pm to midnight Fri", which is one evening. */
const MIDNIGHT_BEFORE_END_DAY = new RegExp(
  `((?:(?<!\\w)${DATE_WORD},?\\s+(?:at\\s+)?${RANGE_START}|${RANGE_START},?\\s+(?:on\\s+)?${DATE_WORD})\\s*${RANGE_WORD}\\s*)midnight\\s+(?:on\\s+)?(${END_DAY})`,
  "i",
);
/** "noon to Sat midnight": the noon */
const WORD_STARTS_RANGE = new RegExp(`\\b(midnight|noon)(?=(?:,?\\s+(?:on\\s+)?${DATE_WORD})?\\s*${RANGE_WORD})`, "gi");
const clockTime = (word: string) => (word.toLowerCase() === "noon" ? "12pm" : "12am");
/** `text` with the "midnight" and "noon" of its ranges as 12am and 12pm */
const wordsToTimes = (text: string) =>
  text
    // Chrono also moves "9am Fri to 12am" back, but not "Fri 9am to 12am"
    .replace(WORD_AFTER_RANGE, (_m, from: string, date: string | undefined, to: string, word: string, at: number) =>
      [date ? `${apartFrom(text.slice(0, at))}${date} ` : "", from, to, clockTime(word)].join(""),
    )
    .replace(WORD_BEFORE_RANGE, clockTime);

/** `rest` with those words back as typed, for a title such as "Sat 2pm Review noon-3 logs" */
const timesToWords = (rest: string, typed: string) => {
  const midnight = typed.match(/midnight/i)?.[0];
  const noon = typed.match(/noon/i)?.[0];
  if (midnight && !/\b12\s?am?\b/i.test(typed)) rest = rest.replace(/\b12am\b/g, midnight);
  if (noon && !/\b12\s?pm?\b/i.test(typed)) rest = rest.replace(/\b12pm\b/g, noon);
  return rest;
};

/** Further off than this, an end with no year fell before the start and chrono took it for the next year's */
const TOO_LONG_DAYS = 300;

const AT = /\bat\s+(.+)$/i;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const onDay = (day: Date, time: Date) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes());
/** Days from `a` to `b` by the calendar, so a clock change doesn't count */
const daysBetween = (a: Date, b: Date) =>
  Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      86400_000,
  );
/** With no am or pm, 1 to 6 is the afternoon */
const inAfternoon = (time: Date) => time.getHours() >= 1 && time.getHours() <= 6;
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
/** 11:59 PM */
const LAST_MINUTE = 24 * 60 - 1;
/** `start` in the half of the day that makes the range to `end` shortest: "6-7am", "11-12pm", "10-1pm" */
function nearestBefore(end: Date, start: Date): Date {
  const morning = minutesOf(start) % 720;
  const length = (from: number) => (minutesOf(end) - from + 1440) % 1440 || 1440;
  const best = length(morning) < length(morning + 720) ? morning : morning + 720;
  return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, best);
}

/**
 * Whether the text gave the end a day of its own. Chrono's `isCertain` doesn't say: it's as sure of the day in
 * "Nov 18 9am to 5pm". Nor does an end on another day: that's where it puts the end of "12:30-1:30", and "midnight"
 * can come out weeks away. With a range of times as well as one of days ("12:30-1:30 Nov 18-20"), the times are the
 * first day's.
 */
function endsOnTypedDay(hit: chrono.ParsedResult): boolean {
  return !!hit.end && hit.text.match(RANGE_WORDS)?.length === 1 && ENDS_ON_A_DAY.test(hit.text);
}

/** Chrono swaps the ends of a range typed backwards, such as "tomorrow 9am to today 5pm" */
function isSwapped(hit: chrono.ParsedResult, now: Date): boolean {
  const [first] = chrono.parse(hit.text.split(RANGE_WORDS)[0], now, { forwardDate: true });
  const typed = first?.start.date();
  return !!typed && !!hit.end && daysBetween(typed, hit.end.date()) === 0 && daysBetween(typed, hit.start.date()) < 0;
}

export function parseQuickEvent(input: string, opts: ParseOptions = {}): ParsedEvent {
  return parse(input, opts, true) ?? (parse(input, opts, false) as ParsedEvent);
}

/**
 * With `closeOfDay`, the midnight of "to Sat midnight" is the end of Saturday, where "to Sat 12am" is its start. It's
 * read as a minute before, which keeps the end on its own day, and the minute is added after. Undefined if the text has
 * such a midnight but it didn't come out as the end.
 */
function parse(input: string, opts: ParseOptions, closeOfDay: boolean): ParsedEvent | undefined {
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
  let multiDay = false;
  let endsAtDaysClose = false;
  if (closeOfDay) {
    const dayFirst = text.replace(MIDNIGHT_BEFORE_END_DAY, "$1$2 midnight");
    text = dayFirst.replace(MIDNIGHT_ON_END_DAY, "$1 at 11:59pm");
    endsAtDaysClose = text !== dayFirst;
    if (endsAtDaysClose) text = text.replace(WORD_STARTS_RANGE, clockTime);
  }
  text = addColons(wordsToTimes(text));
  text = text.replace(SHORT_MERIDIEM, "$1$2m");
  text = text.replace(DAY_FIRST_END, "$1$3 $2");
  // Before "9:15 to 10:30 Nov 18" is turned around, which puts the day right after the "to"
  const endsOnADay = ENDS_ON_A_DAY.test(text);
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
  // "Fri 9am to Sun 5": the same for the end's
  if (hit?.end && endsOnADay && hit.start.isCertain("hour") && !hit.end.isCertain("hour")) {
    const dateEnd = hit.index + hit.text.length;
    if (LEADING_HOUR.test(text.slice(dateEnd))) {
      const retry = text.slice(0, dateEnd) + text.slice(dateEnd).replace(LEADING_HOUR, " at ");
      const [again] = chrono.parse(retry, now, { forwardDate: true });
      if (again?.end?.isCertain("hour") && daysBetween(again.start.date(), again.end.date()) > 0) {
        text = retry;
        hit = again;
      }
    }
  }
  if (hit) {
    text = text.slice(0, hit.index) + " " + text.slice(hit.index + hit.text.length);
    const typedEndDay = endsOnADay && endsOnTypedDay(hit);
    const swapped = typedEndDay && isSwapped(hit, now);
    const s = swapped && hit.end ? hit.end : hit.start;
    const e = swapped ? hit.start : hit.end;
    const hasDate = s.isCertain("day") || s.isCertain("weekday") || s.isCertain("month");
    allDay = !s.isCertain("hour");
    let startDate = s.date();
    // A bare time ("9:30", "3pm") goes on the day selected in the navigator, even if it's passed
    if (!hasDate) startDate = allDay ? day : onDay(day, startDate);
    const endHasMeridiem = e?.isCertain("meridiem") ?? false;
    // Days from the start's to the end's, when the text gave the end its own
    let days = 0;
    if (e && typedEndDay && !allDay) {
      // "9am to Sun 5pm" starts on the selected day, so Sunday is the next one from there, not from today
      const weekday = !hasDate && !e.isCertain("day") ? e.get("weekday") : null;
      days = weekday === null ? daysBetween(startDate, e.date()) : (weekday - startDate.getDay() + 7) % 7;
      if (days < 0 || (days > TOO_LONG_DAYS && !e.isCertain("year"))) {
        warnings.push("The end date is before the start, so it ends on the first day");
        days = 0;
      }
    }
    multiDay = days > 0;
    if (!allDay && !s.isCertain("meridiem")) {
      if (e && endHasMeridiem && !multiDay) {
        startDate = nearestBefore(e.date(), startDate);
      } else if (inAfternoon(startDate)) {
        // "at 3" with no am/pm: 1–6 o'clock means afternoon
        startDate = new Date(startDate.getTime() + 12 * 3600_000);
      }
    }
    start = allDay ? startOfDay(startDate) : startDate;
    if (e) {
      let endDate = e.date();
      if (multiDay) {
        // "Sunday" ends at the start's time, "Sunday evening" at chrono's
        const hasTime = e.isCertain("hour") || /\b(?:morning|afternoon|evening|night)\b/i.test(hit.text);
        const time = hasTime ? endDate : start;
        const later = e.isCertain("hour") && !endHasMeridiem && inAfternoon(time) ? 12 : 0;
        endDate = new Date(
          start.getFullYear(),
          start.getMonth(),
          start.getDate() + days,
          time.getHours() + later,
          time.getMinutes(),
        );
      } else if (!allDay) {
        endDate = onDay(start, endDate);
        // "12:30-1:30": chrono reads the end as 1:30 AM. An end that says am or pm is only ever the next day's.
        const step = endHasMeridiem ? 24 : 12;
        while (endDate <= start) endDate = new Date(endDate.getTime() + step * 3600_000);
      } else {
        endDate = startOfDay(endDate);
      }
      end = endDate;
    }
    if (endsAtDaysClose) {
      if (!end || minutesOf(end) !== LAST_MINUTE || minutesOf(start) === LAST_MINUTE) return undefined;
      end = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
    }
  } else {
    if (endsAtDaysClose) return undefined;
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
  text = timesToWords(squash(text.split(MARK).join(" ")), input);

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

  return { title, start, end: end as Date, allDay, multiDay, calendarToken, location, warnings };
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
