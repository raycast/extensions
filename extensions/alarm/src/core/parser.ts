import type { RecurrenceRule } from "./types";
import { computeNextOccurrence } from "./recurrence";
export interface ParsedAlarm {
  title: string;
  tags: string[];
  hour: number;
  minute: number;
  second: number;
  triggerAt: Date;
  recurrence: RecurrenceRule;
  isRelative: boolean;
  rolledOverToTomorrow: boolean;
  explicitCreate: boolean;
  hasExplicitDate: boolean;
}

export type ParseResult =
  | { ok: true; value: ParsedAlarm }
  | {
      ok: false;
      code:
        | "empty"
        | "no_time"
        | "invalid_time"
        | "missing_time"
        | "past_explicit_time"
        | "ambiguous";
      message: string;
    };
const messages = {
  empty: "Enter a time",
  invalid_time: "Invalid time — try 7:30am or 30m",
  missing_time: "Add a time, like 8am",
  past_explicit_time: "That time has already passed today",
  ambiguous: "Choose one time",
  no_time: "Try 30m, 7:30am, 明早7点",
};
const fail = (code: keyof typeof messages): ParseResult => ({
  ok: false,
  code,
  message: messages[code],
});
const weekday =
  "sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?";
const dayIndex = (s: string) =>
  ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(
    s.slice(0, 3).toLowerCase(),
  );
const cnDay = (s: string) => "日一二三四五六天".indexOf(s) % 7;
const unit =
  /(\d+(?:\.\d+)?|一)?\s*(个半小时|半小时|个?小时|分钟|秒|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)/gi;
const duration = new RegExp(
  "(?<![a-z0-9.:-])(?:in\\s+)?(?:" +
    "(?=\\d|一|半)" +
    unit.source +
    "(?:\\s*(?=\\d))?)+后?(?![a-z0-9])",
  "gi",
);
const clock =
  /(?<![a-z0-9.:-])(?:at\s+)?(明早|早上|上午|中午|下午|今晚|晚上|凌晨)?\s*(\d+)(?:(?::(\d{2})(?::(\d{2}))?|点(?:\s*(半|\d{1,2}分?))?)\s*(am|pm)?|\s*(am|pm))(?![a-z0-9:])/gi;
export function parseAlarmInput(input: string, now = new Date()): ParseResult {
  if (!input.trim()) return fail("empty");
  const tags: string[] = [];
  const explicitCreate = input.trimStart().startsWith("@");
  let text = input
    .trim()
    .replace(/^@/, "")
    .replace(/(?<!\S)#([\p{L}\p{N}_-]+)/gu, (_, tag: string) => {
      if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase()))
        tags.push(tag);
      return " ";
    });
  let recurrence: RecurrenceRule = { kind: "none" };
  const weekly = new RegExp(
    "\\bevery\\s+((?:" +
      weekday +
      ")(?:\\s*(?:[,/&]|and)\\s*(?:" +
      weekday +
      "))*)\\b",
    "i",
  );
  text = text
    .replace(weekly, (_, days: string) => {
      recurrence = {
        kind: "weekly",
        daysOfWeek: days.split(/\s*(?:[,/&]|and)\s*/i).map(dayIndex),
      };
      return " ";
    })
    .replace(
      /每周([一二三四五六日天](?:\s*[、,，]?\s*[一二三四五六日天])*)/,
      (_, days: string) => {
        recurrence = {
          kind: "weekly",
          daysOfWeek: [...days.replace(/[、,，\s]/g, "")].map(cnDay),
        };
        return " ";
      },
    )
    .replace(
      /每天|工作日|周末|\b(?:every day|daily|(?:every )?weekdays?|(?:every )?weekends?)\b/i,
      (s) => {
        recurrence = {
          kind: /工作日|weekday/i.test(s)
            ? "weekdays"
            : /周末|weekend/i.test(s)
              ? "weekends"
              : "daily",
        };
        return " ";
      },
    );
  const datePattern = new RegExp(
    "今天|明天|后天|下?周[一二三四五六日天]|\\b(?:today|tomorrow|(?:next )?(?:" +
      weekday +
      "))\\b",
    "i",
  );
  const date = text.match(datePattern)?.[0].toLowerCase();
  text = text.replace(datePattern, " ");
  if (/(?:^|\s)-\d+(?:\.\d+)?\s*(?:小时|分钟|秒|h|m|s)/i.test(text))
    return fail("invalid_time");
  if (/\d:\d{2}\s*[-–—]\s*\d+:\d{2}/.test(text)) return fail("ambiguous");
  if (recurrence.kind !== "none" && (date || /明早|今晚/.test(text)))
    return fail("ambiguous");
  const times = [...text.matchAll(clock)],
    durations = [...text.matchAll(duration)];
  if (times.length + durations.length > 1) return fail("ambiguous");
  if (!times.length && !durations.length)
    return fail(
      date || recurrence.kind !== "none" || /明早|今晚/.test(text)
        ? "missing_time"
        : "no_time",
    );
  const title = text
    .replace((times[0] ?? durations[0])[0], " ")
    .trim()
    .replace(/\s+/g, " ");
  let wall: Pick<ParsedAlarm, "hour" | "minute" | "second"> | undefined;
  let triggerAt: Date,
    rolledOverToTomorrow = false;
  if (durations.length) {
    if (date || recurrence.kind !== "none") return fail("ambiguous");
    let seconds = 0;
    for (const [, digits, u] of durations[0][0].matchAll(unit)) {
      if (!digits && u !== "半小时") return fail("no_time");
      const value = digits === "一" ? 1 : Number(digits || 0);
      seconds +=
        (value + (u.includes("半") ? 0.5 : 0)) *
        (/小时|h/i.test(u) ? 3600 : /分钟|m/i.test(u) ? 60 : 1);
    }
    triggerAt = new Date(+now + seconds * 1000);
    if (!(triggerAt > now)) return fail("invalid_time");
  } else {
    const [, period, h, m, s, cn, ampm, bare] = times[0];
    const suffix = (ampm || bare)?.toLowerCase();
    let hour = +h;
    const minute = cn === "半" ? 30 : parseInt(cn || m || "0"),
      second = Number(s || 0);
    if (
      hour > 23 ||
      minute > 59 ||
      second > 59 ||
      (suffix && (hour < 1 || hour > 12))
    )
      return fail("invalid_time");
    if (suffix) hour = (hour % 12) + (suffix === "pm" ? 12 : 0);
    else if (
      (/下午|晚上|今晚/.test(period) && hour < 12) ||
      (period === "中午" && hour < 11)
    )
      hour += 12;
    else if (hour === 12 && /凌晨|早上|上午|明早|晚上|今晚/.test(period))
      hour = 0;
    wall = { hour, minute, second };
    let offset =
      period === "明早" || date === "明天" || date === "tomorrow"
        ? 1
        : date === "后天"
          ? 2
          : 0;
    const midnight = hour === 0 && /今晚|晚上/.test(period);
    if (midnight) offset++;
    const today = date === "今天" || date === "today" || period === "今晚";
    if (date && !/今天|明天|后天|today|tomorrow/.test(date)) {
      const day = date.includes("周")
        ? cnDay(date.slice(-1))
        : dayIndex(date.replace("next ", ""));
      offset = /下周|next /.test(date)
        ? 7 - ((now.getDay() + 6) % 7) + ((day + 6) % 7)
        : (day - now.getDay() + 7) % 7;
      if (midnight) offset++;
      triggerAt = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        hour,
        minute,
        second,
      );
      if (triggerAt <= now) triggerAt.setDate(triggerAt.getDate() + 7);
    } else if (offset || today) {
      triggerAt = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + offset,
        hour,
        minute,
        second,
      );
      if (triggerAt <= now) return fail("past_explicit_time");
    } else {
      triggerAt = computeNextOccurrence(hour, minute, second, recurrence, now);
      rolledOverToTomorrow =
        recurrence.kind === "none" && triggerAt.getDate() !== now.getDate();
    }
  }
  return {
    ok: true,
    value: {
      title,
      tags,
      hour: wall?.hour ?? triggerAt.getHours(),
      minute: wall?.minute ?? triggerAt.getMinutes(),
      second: wall?.second ?? triggerAt.getSeconds(),
      triggerAt,
      recurrence,
      isRelative: !!durations.length,
      rolledOverToTomorrow,
      explicitCreate,
      hasExplicitDate: !!date || /明早|今晚/.test(times[0]?.[1] ?? ""),
    },
  };
}
