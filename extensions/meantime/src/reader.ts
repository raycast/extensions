// Reading what was typed or pasted. Machine formats first (epochs, IDs, ISO, logs),
// then English the way people write it. Every reading says how it was read, and when
// an input could mean more than one thing, the others come along as alternatives
// (offered as "Read As…"). No Raycast here, so it runs under `node --test`.
import { DateTime } from "luxon";

import { findZone, localZone, type Zone } from "./time.ts";

export type Reading = {
  moment: DateTime; // in UTC
  how: string; // how it was read, said plainly
  zone?: Zone; // a zone the input named, if any
};

// The likeliest reading first, then the other things it could be. Empty: can't read it.
export function readAll(input: string, now: DateTime = DateTime.utc()): Reading[] {
  const second = now.toUTC().startOf("second");
  const text = clean(input);
  if (text === "" || /^(now|right now|rn)$/i.test(text)) return [{ moment: second, how: "Now" }];
  for (const reader of [numeric, ids, machine, english]) {
    const found = reader(text, second);
    if (found.length) return dedupe(found);
  }
  return dedupe(inLine(text, second));
}

export function read(input: string, now?: DateTime): Reading | undefined {
  return readAll(input, now)[0];
}

function clean(input: string): string {
  let text = input.trim().replace(/\s+/g, " ");
  // Wrapping quotes or brackets from a copy: "…", […], (…)
  while (/^(["'`[(]).*(["'`\])])$/.test(text) && pairs(text[0], text[text.length - 1])) {
    text = text.slice(1, -1).trim();
  }
  return text;
}

function pairs(open: string, close: string): boolean {
  return ({ '"': '"', "'": "'", "`": "`", "[": "]", "(": ")" } as Record<string, string>)[open] === close;
}

function dedupe(readings: Reading[]): Reading[] {
  const seen = new Set<string>();
  return readings.filter((r) => {
    const key = `${r.moment.toMillis()}|${r.zone?.iana ?? ""}`;
    if (!r.moment.isValid || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const utcMillis = (ms: number | undefined, how: string): Reading | undefined =>
  ms === undefined || !Number.isFinite(ms) ? undefined : { moment: DateTime.fromMillis(ms, { zone: "utc" }), how };

// ---------- Numbers: epochs and their cousins ----------

const FROM_1601 = 11_644_473_600_000; // ms from 1601 (Windows, WebKit) to 1970
const FROM_1582 = 12_219_292_800_000; // ms from 1582 (UUID v1) to 1970

type Kind = { how: string; millis: (value: number, whole: bigint) => number | undefined };

// In order of how often each turns up, which breaks ties. Excel and Julian only
// answer inside their own narrow ranges, so they come before the Apple and GPS clocks.
const KINDS: Kind[] = [
  { how: "Epoch seconds", millis: (v) => v * 1000 },
  { how: "Epoch milliseconds", millis: (v) => v },
  { how: "Epoch nanoseconds", millis: (_, b) => Number(b / 1_000_000n) },
  { how: "Epoch microseconds", millis: (v) => v / 1000 },
  { how: "Windows FILETIME (LDAP, Active Directory)", millis: (_, b) => Number(b / 10_000n) - FROM_1601 },
  { how: "WebKit / Chrome time", millis: (_, b) => Number(b / 1000n) - FROM_1601 },
  {
    how: "Discord snowflake ID",
    millis: (_, b) => (b > 10n ** 14n ? Number(b >> 22n) + 1_420_070_400_000 : undefined),
  },
  {
    how: "X (Twitter) snowflake ID",
    millis: (_, b) => (b > 10n ** 14n ? Number(b >> 22n) + 1_288_834_974_657 : undefined),
  },
  { how: "Excel date", millis: (v) => (v > 20_000 && v < 80_000 ? (v - 25_569) * 86_400_000 : undefined) },
  { how: "Julian day", millis: (v) => (v > 2_400_000 && v < 2_500_000 ? (v - 2_440_587.5) * 86_400_000 : undefined) },
  { how: "Apple absolute time (Cocoa, seconds since 2001)", millis: (v) => (v + 978_307_200) * 1000 },
  { how: "Apple absolute time, nanoseconds", millis: (_, b) => Number(b / 1_000_000n) + 978_307_200_000 },
  { how: "HFS+ time (seconds since 1904)", millis: (v) => (v - 2_082_844_800) * 1000 },
  { how: "GPS time (seconds since 1980)", millis: (v) => (v + 315_964_800 - 18) * 1000 },
];

const plausible = (r: Reading) => r.moment.year >= 1980 && r.moment.year <= 2100;

// The likeliest is the first kind (by how common it is) that lands between 30 years
// ago and 5 years ahead; failing that, the nearest. The rest come along as alternatives.
function rank(readings: Reading[], now: DateTime): Reading[] {
  const ok = readings.filter(plausible);
  const years = (r: Reading) => r.moment.diff(now, "years").years;
  const best =
    ok.find((r) => years(r) >= -30 && years(r) <= 5) ??
    [...ok].sort((a, b) => Math.abs(years(a)) - Math.abs(years(b)))[0];
  return best ? [best, ...ok.filter((r) => r !== best)] : [];
}

function numbers(value: number, whole: bigint, now: DateTime, prefix = ""): Reading[] {
  const readings = KINDS.map((kind) => utcMillis(kind.millis(value, whole), prefix + kind.how)).filter(
    (r): r is Reading => r !== undefined,
  );
  return rank(readings, now);
}

function numeric(text: string, now: DateTime): Reading[] {
  if (!/^\d{5,20}(\.\d+)?$/.test(text)) return [];
  const [int] = text.split(".");
  const value = Number(text);
  const results: Reading[] = [];
  // Compact dates come first when they're real dates: 20261124, 20261124140000
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2})(\d{2})?)?$/);
  if (compact && [8, 12, 14].includes(text.length)) {
    const [, y, mo, d, h = "0", mi = "0", sec = "0"] = compact;
    const moment = DateTime.utc(+y, +mo, +d, +h, +mi, +sec);
    if (moment.isValid && moment.year >= 1980 && moment.year <= 2100) {
      results.push({ moment, how: text.length === 8 ? "Date (YYYYMMDD)" : "Date and time, compact, read as UTC" });
    }
  }
  return [...results, ...numbers(value, BigInt(int), now)];
}

// ---------- IDs and hex: values that carry a time ----------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function ids(text: string, now: DateTime): Reading[] {
  const hex = text.match(/^0x([0-9a-f]+)$/i);
  if (hex) return numbers(parseInt(hex[1], 16), BigInt(`0x${hex[1]}`), now, "Hex, ").slice(0, 3);

  if (/^[0-9a-f]{24}$/i.test(text)) {
    const r = utcMillis(parseInt(text.slice(0, 8), 16) * 1000, "MongoDB ObjectId");
    return r && plausible(r) ? [r] : [];
  }

  const uuid = text.match(/^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f])([0-9a-f]{3})-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  if (uuid) {
    const [, a, b, version, c] = uuid;
    let ms: number | undefined;
    if (version === "1") ms = Number(BigInt(`0x${c}${b}${a}`) / 10_000n) - FROM_1582;
    if (version === "6") ms = Number(BigInt(`0x${a}${b}${c}`) / 10_000n) - FROM_1582;
    if (version === "7") ms = parseInt(`${a}${b}`, 16);
    const r = utcMillis(ms, `UUID version ${version}`);
    return r ? [r] : [];
  }

  if (/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i.test(text)) {
    let ms = 0;
    for (const ch of text.slice(0, 10).toUpperCase()) ms = ms * 32 + CROCKFORD.indexOf(ch);
    const r = utcMillis(ms, "ULID");
    return r && plausible(r) ? [r] : [];
  }
  return [];
}

// ---------- Machine timestamps ----------

const OFFSET_AT_END = /(z|[+-]\d{2}(:?\d{2})?)$/i;

// Zoneless timestamps are read as UTC (logs usually are), and the same wall time
// here comes along as the alternative.
function withLocal(reading: Reading, wall: DateTime, how: string): Reading[] {
  const local = DateTime.fromObject(wall.toObject(), { zone: localZone() });
  return [reading, { moment: local.toUTC(), how: `${how}, read as local time` }];
}

function machine(text: string, now: DateTime): Reading[] {
  // ISO 8601 and its relatives: 2026-11-24T14:00:00Z, 2026-11-24 14:00:00,123,
  // Go's "2026-11-24 14:00:00.123 -0800 PST m=+0.1", Postgres "…-08", week and
  // ordinal dates (2026-W48-2, 2026-328), basic format (20261124T140000Z).
  if (/^\d{4}-?(\d{2}|W\d{2}|\d{3})/.test(text) && !/^\d{5,}$/.test(text)) {
    const iso = text
      .replace(/ m=[+-][\d.]+$/, "") // Go's monotonic clock
      .replace(/(\d)\s+([+-]\d{2}:?\d{2})(\s+[A-Za-z]{2,5})?$/, "$1$2") // " -0800 PST"
      .replace(/(\d{2}:\d{2}:\d{2}),(\d+)/, "$1.$2") // log4j and Python: comma millis
      .replace(/^(\d{4}-\d{2}-\d{2})[ _](\d)/, "$1T$2")
      .replace(/(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)([+-]\d{2})$/, "$1$2:00") // Postgres: …-08
      .replace(/ (UTC|GMT)$/i, "Z");
    const hadZone = OFFSET_AT_END.test(iso);
    const moment = DateTime.fromISO(iso, { zone: "utc", setZone: true });
    if (moment.isValid) {
      const how = text.includes(" m=")
        ? "Go time"
        : /W\d{2}/.test(text)
          ? "ISO week date"
          : /^\d{4}-\d{3}$/.test(text)
            ? "Ordinal date"
            : !/[T ]\d/.test(text) && !/^\d{8}T/.test(text)
              ? "Date"
              : /,\d+/.test(text)
                ? "Date and time (log4j, Python)"
                : text.includes("T")
                  ? "ISO 8601"
                  : "Date and time";
      const reading = { moment: moment.toUTC(), how: hadZone ? how : `${how}, read as UTC` };
      return hadZone || how === "Date" || how.includes("week") || how.includes("Ordinal")
        ? [reading]
        : withLocal(reading, moment, how);
    }
  }

  // X.509 UTCTime and GeneralizedTime: 261124140000Z, 20261124140000Z
  const x509 = text.match(/^(\d{2}|\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(\.\d+)?Z$/);
  if (x509) {
    const year = x509[1].length === 2 ? (+x509[1] >= 50 ? 1900 : 2000) + +x509[1] : +x509[1];
    const moment = DateTime.utc(year, +x509[2], +x509[3], +x509[4], +x509[5], +(x509[6] ?? 0));
    if (moment.isValid) return [{ moment, how: x509[1].length === 2 ? "X.509 UTCTime" : "X.509 GeneralizedTime" }];
  }

  // Email and HTTP dates: RFC 2822, RFC 1123, RFC 850, cookies (Tue, 24-Nov-2026 …)
  const mail = text.replace(/(\d{1,2})-([A-Za-z]{3})-(\d{2,4})/, "$1 $2 $3");
  const rfc = DateTime.fromRFC2822(mail, { setZone: true });
  if (rfc.isValid) return [{ moment: rfc.toUTC(), how: "RFC 2822 (email)" }];
  const http = DateTime.fromHTTP(text, { setZone: true });
  if (http.isValid) {
    if (/GMT$/i.test(text)) return [{ moment: http.toUTC(), how: "HTTP date (RFC 1123)" }];
    return withLocal({ moment: http.toUTC(), how: "ctime, read as UTC" }, http, "ctime");
  }

  // Web server log: 24/Nov/2026:14:00:00 -0700
  const web = text.match(/^(\d{1,2}\/[A-Za-z]{3}\/\d{4}):(\d{2}:\d{2}:\d{2})\s*([+-]\d{4})$/);
  if (web) {
    const moment = DateTime.fromFormat(`${web[1]} ${web[2]} ${web[3]}`, "d/MMM/yyyy HH:mm:ss ZZZ", { setZone: true });
    if (moment.isValid) return [{ moment: moment.toUTC(), how: "Web server log (Apache, nginx)" }];
  }

  // Kubernetes klog: I1124 14:00:00.123456
  const klog = text.match(/^[IWEF](\d{2})(\d{2}) (\d{2}):(\d{2}):(\d{2})(\.\d+)?/);
  if (klog) {
    const ms = klog[6] ? Math.floor(Number(`0${klog[6]}`) * 1000) : 0;
    let moment = DateTime.utc(now.year, +klog[1], +klog[2], +klog[3], +klog[4], +klog[5], ms);
    if (moment.isValid) {
      if (moment > now.plus({ days: 1 })) moment = moment.minus({ years: 1 });
      return withLocal({ moment, how: "Kubernetes klog, read as UTC" }, moment, "Kubernetes klog");
    }
  }
  return [];
}

// ---------- English ----------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  "twenty-five": 25,
  thirty: 30,
  forty: 40,
  "forty-five": 45,
  fifty: 50,
  couple: 2,
  few: 3,
};
const UNITS: Record<string, string> = {
  s: "seconds",
  sec: "seconds",
  secs: "seconds",
  second: "seconds",
  seconds: "seconds",
  m: "minutes",
  min: "minutes",
  mins: "minutes",
  minute: "minutes",
  minutes: "minutes",
  h: "hours",
  hr: "hours",
  hrs: "hours",
  hour: "hours",
  hours: "hours",
  d: "days",
  day: "days",
  days: "days",
  w: "weeks",
  wk: "weeks",
  wks: "weeks",
  week: "weeks",
  weeks: "weeks",
  mo: "months",
  month: "months",
  months: "months",
  y: "years",
  yr: "years",
  yrs: "years",
  year: "years",
  years: "years",
};
// Parts of the day: an hour on their own, and whether they make 3 into 3pm.
const PERIODS: Record<string, { hour: number; pm: boolean }> = {
  morning: { hour: 9, pm: false },
  afternoon: { hour: 15, pm: true },
  evening: { hour: 18, pm: true },
  tonight: { hour: 21, pm: true },
  night: { hour: 21, pm: true },
};
const FILLERS = new Set([
  "at",
  "on",
  "the",
  "of",
  "around",
  "about",
  "approximately",
  "approx",
  "~",
  "ish",
  "-",
  "by",
  "from",
  "this",
  "in",
  "time",
]);

type Clock = {
  hour: number;
  minute: number;
  second: number;
  millis: number;
  meridiem?: "am" | "pm";
  seconds: boolean;
  padded: boolean;
};

function clockOf(token: string): Clock | undefined {
  const t = token.replace(/\.$/, "");
  if (t === "noon" || t === "midday")
    return { hour: 12, minute: 0, second: 0, millis: 0, meridiem: "pm", seconds: false, padded: false };
  if (t === "midnight")
    return { hour: 0, minute: 0, second: 0, millis: 0, meridiem: "am", seconds: false, padded: false };
  // 15h30, 1530h
  const french = t.match(/^(\d{1,2})h(\d{2})?$/) ?? t.match(/^(\d{2})(\d{2})h$/);
  if (french) return clockOf(`${french[1]}:${french[2] ?? "00"}`);
  const m =
    t.match(/^(\d{1,2})(?:[:.](\d{2}))?(?::(\d{2})(?:[.,](\d+))?)?(am|pm|a|p)?$/) ??
    t.match(/^(\d{2})(\d{2})()()(am|pm|a|p)?$/);
  if (!m) return undefined;
  let hour = Number(m[1]);
  const minute = Number(m[2] || 0);
  const second = Number(m[3] || 0);
  const millis = m[4] ? Number(`0.${m[4]}`) * 1000 : 0;
  const meridiem = m[5] ? (m[5][0] === "p" ? "pm" : "am") : undefined;
  if (meridiem && (hour < 1 || hour > 12)) return undefined;
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  // "1530" alone is a clock only with no meridiem; "153" isn't one at all
  if (!m[2] && !meridiem && m[1].length > 2) return undefined;
  return {
    hour,
    minute,
    second,
    millis,
    meridiem,
    seconds: m[3] !== undefined && m[3] !== "",
    padded: m[1].length === 2 && m[1][0] === "0",
  };
}

function monthOf(word: string): number | undefined {
  if (word.length < 3) return undefined;
  const i = MONTHS.findIndex(
    (m) =>
      word.startsWith(m) &&
      "january february march april may june july august september sept october november december".includes(word),
  );
  return i >= 0 ? i + 1 : undefined;
}

function weekdayOf(word: string): number | undefined {
  if (word.length < 3) return undefined;
  const i = WEEKDAYS.findIndex(
    (d) =>
      word.startsWith(d) &&
      "monday tuesday wednesday thursday friday saturday sunday tues thur thurs weds".includes(word),
  );
  return i >= 0 ? i + 1 : undefined;
}

// Turn the ways people say things into one shape the token loop can read.
function normalize(text: string): string {
  let s = ` ${text.toLowerCase()} `
    .replace(/[,;]/g, " ")
    .replace(/\b(a|p)\.m\.?/g, "$1m")
    .replace(/(\d)\s+(am|pm|a|p)\b/g, "$1$2")
    .replace(/\b(\d{1,2})(st|nd|rd|th)\b/g, "$1")
    .replace(/o'?clock/g, "")
    .replace(/(\d)ish\b/g, "$1")
    .replace(/\b(end of (the )?(business )?day|close of business|eod|eob|cob)\b/g, "5pm")
    .replace(/\b(start of (the )?day|sod)\b/g, "9am")
    .replace(/\b(lunchtime|lunch)\b/g, "noon")
    .replace(/\bday after tomorrow\b/g, "+2days")
    .replace(/\bday before yesterday\b/g, "-2days")
    .replace(/\blast night\b/g, "yesterday tonight")
    .replace(/\bhalf an? hour\b/g, "30 minutes")
    .replace(/\ban? hour and a half\b/g, "90 minutes")
    .replace(/\b(a )?couple( of)?\b/g, "2")
    .replace(/\ba few\b/g, "3");
  for (const [word, n] of Object.entries(WORD_NUMBERS)) s = s.replace(new RegExp(`\\b${word}\\b(?= )`, "g"), String(n));
  s = s
    .replace(/\b(\d+) and a half (\w+)/g, "$1.5 $2")
    .replace(/\bhalf past (\d{1,2})\b/g, "$1:30")
    .replace(/\bquarter (past|after) (\d{1,2})\b/g, "$2:15")
    .replace(/\bquarter (to|til|till|of) (\d{1,2})\b/g, (_, __, h) => `${(+h + 11) % 12 || 12}:45`)
    .replace(
      /\b(\d{1,2}) (?:minutes? )?(past|after) (\d{1,2})\b/g,
      (_, m, __, h) => `${h}:${String(m).padStart(2, "0")}`,
    )
    .replace(
      /\b(\d{1,2}) (?:minutes? )?(to|til|till) (\d{1,2})\b/g,
      (_, m, __, h) => `${(+h + 11) % 12 || 12}:${String(60 - +m).padStart(2, "0")}`,
    )
    .replace(/\bin the (morning|afternoon|evening)\b/g, "$1")
    .replace(/\bat night\b/g, "night");
  return s.replace(/\s+/g, " ").trim();
}

type Parts = {
  zone?: Zone;
  clock?: Clock;
  period?: keyof typeof PERIODS;
  date?: { year?: number; month: number; day: number; dayFirst?: boolean; ambiguous?: boolean };
  shiftDays?: number; // yesterday, tomorrow
  weekday?: { day: number; which: "this" | "next" | "last" };
  relative?: { amount: number; unit: string }[];
  machineLike: boolean; // has seconds and no am/pm: a log line, not a person
  words: string[]; // for the "how"
};

function english(text: string, now: DateTime): Reading[] {
  const parts = tokens(normalize(text));
  if (!parts) return [];
  return build(parts, now);
}

function tokens(normalized: string): Parts | undefined {
  let words = normalized.split(" ").filter(Boolean);
  const parts: Parts = { machineLike: false, words: [] };

  // The zone: the longest run (up to four words) at the end, or else the start.
  for (let take = Math.min(4, words.length); take >= 1 && !parts.zone; take--) {
    for (const end of [true, false]) {
      const slice = end ? words.slice(-take) : words.slice(0, take);
      const phrase = slice.join(" ");
      if (/^\d/.test(phrase) && !/^[+-]/.test(phrase)) continue;
      if (PERIODS[phrase] || monthOf(phrase) || weekdayOf(phrase) || FILLERS.has(phrase)) continue;
      if (["today", "tomorrow", "yesterday", "next", "last", "ago", "now"].includes(phrase)) continue;
      const zone = findZone(phrase);
      if (zone) {
        parts.zone = zone;
        words = end ? words.slice(0, words.length - take) : words.slice(take);
        break;
      }
    }
  }

  if (!parts.zone) {
    const at = words.findIndex(
      (w) =>
        (/^[a-z]{2,5}$/.test(w) || /^[+-]\d{4}$/.test(w)) &&
        !WEEKDAYS.includes(w) &&
        !monthOf(w) &&
        !FILLERS.has(w) &&
        !UNITS[w] &&
        !PERIODS[w] &&
        !["am", "pm", "ago", "now", "next", "last", "noon"].includes(w) &&
        findZone(w),
    );
    if (at >= 0) {
      parts.zone = findZone(words[at]);
      words = words.filter((_, k) => k !== at);
    }
  }

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = words[i + 1];

    // Relative amounts: "in 2 hours", "2h ago", "+1h30m", "90 minutes from now"
    const glued = word.match(/^([+-])?((?:\d+(?:\.\d+)?[a-z]+)+)$/);
    if (glued && [...glued[2].matchAll(/(\d+(?:\.\d+)?)([a-z]+)/g)].every((m) => UNITS[m[2]])) {
      const sign = glued[1] === "-" || words.slice(i + 1).includes("ago") ? -1 : 1;
      const explicit = glued[1] !== undefined || words[i - 1] === "in" || ["ago", "from", "later"].includes(next ?? "");
      if (explicit || (words.length === 1 && !/^\d{3,4}h$/.test(word))) {
        parts.relative ??= [];
        for (const m of glued[2].matchAll(/(\d+(?:\.\d+)?)([a-z]+)/g))
          parts.relative.push({ amount: sign * +m[1], unit: UNITS[m[2]] });
        parts.words.push(word);
        continue;
      }
    }
    if (/^[+-]?\d+(\.\d+)?$/.test(word) && next && UNITS[next]) {
      const after = words.slice(i + 2);
      const back = after[0] === "ago" || word.startsWith("-");
      const forward =
        words[i - 1] === "in" ||
        word.startsWith("+") ||
        after[0] === "later" ||
        (after[0] === "from" && after[1] === "now");
      if (back || forward) {
        parts.relative ??= [];
        parts.relative.push({ amount: (back ? -1 : 1) * Math.abs(+word), unit: UNITS[next] });
        parts.words.push(`${word} ${next}`);
        i++;
        continue;
      }
    }
    if (["ago", "later"].includes(word) || (word === "now" && words[i - 1] === "from")) continue;

    if (word === "today") {
      parts.shiftDays = 0;
      parts.words.push("Today");
      continue;
    }
    if (word === "tomorrow") {
      parts.shiftDays = 1;
      parts.words.push("Tomorrow");
      continue;
    }
    if (word === "yesterday") {
      parts.shiftDays = -1;
      parts.words.push("Yesterday");
      continue;
    }
    if (PERIODS[word]) {
      parts.period = word as keyof typeof PERIODS;
      if (word === "tonight" && parts.shiftDays === undefined) parts.shiftDays = 0;
      continue;
    }
    if ((word === "next" || word === "last") && (next === "week" || next === "month" || next === "year")) {
      parts.relative ??= [];
      parts.relative.push({ amount: word === "next" ? 1 : -1, unit: UNITS[next] });
      parts.words.push(`${word} ${next}`);
      i++;
      continue;
    }

    const weekday = weekdayOf(word);
    if (weekday) {
      const which = words[i - 1] === "next" ? "next" : words[i - 1] === "last" ? "last" : "this";
      parts.weekday = { day: weekday, which };
      continue;
    }
    if (word === "next" || word === "last") continue; // read with the weekday after it

    // Dates: 11/24/2026, 24.11.26, 2026/11/24
    const numericDate = word.match(/^(\d{1,4})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
    if (numericDate && !clockOf(word)) {
      const [a, b, c] = [numericDate[1], numericDate[2], numericDate[3]];
      if (a.length === 4) parts.date = { year: +a, month: +b, day: +(c ?? 1) };
      else {
        const year = c ? (c.length === 2 ? 2000 + +c : +c) : undefined;
        // English first: month/day, unless the first can't be a month.
        if (+a > 12) parts.date = { year, month: +b, day: +a, dayFirst: true };
        else parts.date = { year, month: +a, day: +b, ambiguous: +b <= 12 && +a !== +b };
      }
      parts.words.push(word);
      continue;
    }

    // Month-name dates: "nov 24 2026", "24 november", "november 24th"
    const month = monthOf(word);
    if (month) {
      let day: number | undefined;
      if (next && /^\d{1,2}$/.test(next) && +next <= 31) {
        day = +next;
        i++;
      } else if (/^\d{1,2}$/.test(words[i - 1] ?? "") && +words[i - 1] <= 31) {
        day = +words[i - 1];
        parts.words.pop();
      }
      if (!day) return undefined;
      let year: number | undefined;
      const after = words[i + 1];
      if (after && /^\d{4}$/.test(after)) {
        year = +after;
        i++;
      }
      parts.date = { month, day, year };
      continue;
    }
    if (/^\d{4}$/.test(word) && parts.date && !parts.date.year && +word >= 1900 && +word <= 2100) {
      parts.date.year = +word; // "tue nov 24 14:00:00 2026" puts the year last
      continue;
    }
    // A day number before a month name: "24 november"
    if (/^\d{1,2}$/.test(word) && next && monthOf(next)) {
      parts.words.push(word);
      continue;
    }

    const clock = clockOf(word);
    if (clock && !parts.clock) {
      parts.clock = clock;
      if (clock.seconds && !clock.meridiem) parts.machineLike = true;
      continue;
    }
    if (FILLERS.has(word)) continue;
    return undefined; // a word we don't know: better to say so than to guess
  }

  const anything =
    parts.clock ||
    parts.date ||
    parts.shiftDays !== undefined ||
    parts.weekday ||
    parts.relative ||
    parts.period ||
    parts.zone;
  return anything ? parts : undefined;
}

function build(parts: Parts, now: DateTime): Reading[] {
  // Zoneless log lines are read as UTC; people mean their own time.
  const machineDate = parts.machineLike && (parts.date !== undefined || parts.weekday !== undefined);
  const zoneId = parts.zone?.iana ?? (machineDate || (parts.machineLike && !parts.shiftDays) ? "UTC" : localZone());
  const readAsUtc = !parts.zone && zoneId === "UTC";

  const make = (opts: { pm?: boolean; dayFirst?: boolean; zone?: string }): DateTime | undefined => {
    const zone = opts.zone ?? zoneId;
    let base = now.setZone(zone);
    if (parts.date) {
      const { month, day } =
        opts.dayFirst && parts.date.ambiguous ? { month: parts.date.day, day: parts.date.month } : parts.date;
      let year = parts.date.year ?? base.year;
      let d = DateTime.fromObject({ year, month, day }, { zone });
      if (!d.isValid) return undefined;
      // No year in a log line: the most recent one.
      if (!parts.date.year && parts.machineLike && d > base.plus({ days: 1 })) {
        year -= 1;
        d = d.set({ year });
      }
      base = d;
    }
    if (parts.shiftDays !== undefined) {
      base = base.plus({ days: parts.shiftDays });
    }
    if (parts.weekday) {
      let diff = (parts.weekday.day - base.weekday + 7) % 7;
      if (parts.weekday.which === "last") diff = diff === 0 ? -7 : diff - 7;
      if (parts.weekday.which === "next" && diff === 0) diff = 7;
      if (!parts.date) base = base.plus({ days: diff });
    }
    for (const r of parts.relative ?? []) base = base.plus({ [r.unit]: r.amount });

    let time: { hour: number; minute: number; second: number; millisecond: number } | undefined;
    if (parts.clock) {
      let hour = parts.clock.hour;
      if (!parts.clock.meridiem && hour >= 1 && hour <= 12 && !parts.clock.padded && !parts.clock.seconds) {
        const pm = opts.pm ?? (parts.period ? PERIODS[parts.period].pm : undefined);
        if (pm === true && hour < 12) hour += 12;
        if (pm === false && hour === 12) hour = 0;
      }
      time = {
        hour,
        minute: parts.clock.minute,
        second: parts.clock.second,
        millisecond: Math.round(parts.clock.millis),
      };
    } else if (parts.period) {
      time = { hour: PERIODS[parts.period].hour, minute: 0, second: 0, millisecond: 0 };
    } else if (parts.date && !parts.relative) {
      time = { hour: 0, minute: 0, second: 0, millisecond: 0 }; // a date alone: the start of it
    }
    if (time) base = base.set(time);
    return base;
  };

  // A bare hour from a person (at 3, 7:30): afternoon for 1 to 6, morning for 7 to 11,
  // with the other half of the day as the alternative.
  const clock = parts.clock;
  const bare =
    clock && !clock.meridiem && !clock.seconds && !clock.padded && !parts.period && clock.hour >= 1 && clock.hour <= 11;
  const preferPm = bare ? clock.hour <= 6 : undefined;

  const how = describe(parts, readAsUtc);
  const readings: Reading[] = [];
  const first = make({ pm: preferPm });
  if (!first) return [];
  readings.push({ moment: first.toUTC(), how, zone: parts.zone });
  if (bare) {
    const other = make({ pm: !preferPm });
    if (other)
      readings.push({ moment: other.toUTC(), how: `${how} (${preferPm ? "morning" : "evening"})`, zone: parts.zone });
  }
  if (parts.date?.ambiguous) {
    const swapped = make({ pm: preferPm, dayFirst: true });
    if (swapped)
      readings.push({
        moment: swapped.toUTC(),
        how: `${how}, day first (${parts.date.day}/${parts.date.month})`,
        zone: parts.zone,
      });
  }
  if (readAsUtc) {
    const local = make({ pm: preferPm, zone: localZone() });
    if (local) readings.push({ moment: local.toUTC(), how: how.replace(", read as UTC", ", read as local time") });
  }
  return readings;
}

function describe(parts: Parts, readAsUtc: boolean): string {
  const bits = parts.date ? parts.words.filter((w) => !/\d[/.-]\d/.test(w) && !/^\d{1,2}$/.test(w)) : [...parts.words];
  if (parts.date) {
    const d = parts.date;
    const month = DateTime.fromObject({ month: d.month }).toFormat("LLL");
    bits.push(`${month} ${d.day}${d.year ? `, ${d.year}` : ""}`);
  } else if (parts.weekday) {
    const name = DateTime.fromObject({ weekday: parts.weekday.day as 1 }).toFormat("cccc");
    bits.push(parts.weekday.which === "this" ? name : `${parts.weekday.which === "next" ? "Next" : "Last"} ${name}`);
  }
  if (parts.period && !parts.clock) bits.push(parts.period[0].toUpperCase() + parts.period.slice(1));
  if (parts.clock) bits.push(clockText(parts.clock));
  if (!bits.length) bits.push("Now");
  let how = bits.join(" ");
  how = how[0].toUpperCase() + how.slice(1);
  if (parts.zone) how += ` in ${parts.zone.label}`;
  if (readAsUtc)
    how += parts.date && parts.machineLike && !parts.date.year ? " (syslog), read as UTC" : ", read as UTC";
  return how;
}

function clockText(c: Clock): string {
  if (c.seconds || c.padded) {
    return `${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}${c.seconds ? `:${String(c.second).padStart(2, "0")}` : ""}`;
  }
  if (!c.meridiem) return c.minute ? `${c.hour}:${String(c.minute).padStart(2, "0")}` : `${c.hour}`;
  const h = c.hour % 12 || 12;
  return `${h}${c.minute ? `:${String(c.minute).padStart(2, "0")}` : ""}${c.hour < 12 ? "am" : "pm"}`;
}

// ---------- A timestamp inside a log line ----------

const IN_LINE: RegExp[] = [
  // Keep the offset in every form the reader knows: Z, -08, -0800, -08:00, and Go's " -0800".
  /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|\s?[+-]\d{2}(?::?\d{2})?(?![\d:]))?/,
  /\d{1,2}\/[A-Za-z]{3}\/\d{4}:\d{2}:\d{2}:\d{2} [+-]\d{4}/,
  /[A-Z][a-z]{2},? \d{1,2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} (?:[+-]\d{4}|GMT|UTC)/,
  /(?:[A-Z][a-z]{2} )?[A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2}(?: \d{4})?/,
  /\b\d{13}\b/,
  /\b1\d{9}(?:\.\d+)?\b/,
];

function inLine(text: string, now: DateTime): Reading[] {
  if (text.length < 12) return [];
  for (const pattern of IN_LINE) {
    const found = text.match(pattern);
    if (found && found[0].length < text.length) {
      const readings = readAll(found[0], now);
      if (readings.length) {
        return readings.map((r) => ({ ...r, how: `${r.how}, found in the line (“${found[0]}”)` }));
      }
    }
  }
  return [];
}
