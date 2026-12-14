import { type DateSpan, MEDIA_FILTERS, type MediaFilter, itemUuid, parseDateQuery } from "../api/model";

/** The most items a tool lists, or changes, in one call. */
export const MAX_ITEMS = 100;
/** How many items Search Photos lists when Ray doesn't say. */
export const DEFAULT_LIMIT = 20;

/** The fields Ray sent, none when it sent no input at all. */
export const fields = <T extends object>(input: T | undefined): Partial<T> => input ?? {};

/** A value as text, however Ray sent it: a number or a boolean as written, a list's values joined by commas. */
function asText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (Array.isArray(value)) return value.map(asText).join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** A value Ray left out or sent blank: undefined; anything else as trimmed text. */
export const given = (value: unknown) => asText(value).trim() || undefined;

/**
 * The items a tool is given, as UUIDs in the order given and each once: the ids Search Photos
 * returns, or Photos' own (`<UUID>/L0/001`), separated by commas, spaces or a JSON list's quotes.
 */
export function parseIds(value: unknown, max = MAX_ITEMS): string[] {
  // A JSON list's brackets and quotes, around each part.
  const bare = (part: string) => part.replace(/^[["']+|[\]"']+$/g, "");
  const parts = (given(value) ?? "").split(/[\s,;]+/).filter(bare);
  if (parts.length === 0) throw new Error("No item given: pass the id of each item, as search-photos returns it.");
  const uuids: string[] = [];
  for (const part of parts) {
    const uuid = itemUuid(bare(part));
    if (!uuid) {
      throw new Error(`"${part}" is not an item id: pass the ids search-photos returns, separated by commas.`);
    }
    if (!uuids.includes(uuid)) uuids.push(uuid);
  }
  if (uuids.length > max) {
    throw new Error(
      max === 1
        ? "One item at a time: pass a single id."
        : `At most ${max} items at a time, not ${uuids.length}: split them into several calls.`,
    );
  }
  return uuids;
}

/** The one item a tool is given. */
export const parseId = (value: unknown) => parseIds(value, 1)[0];

/** `true` or `false` as Ray may write it; `fallback` when left out. */
export function parseFlag(value: unknown, name: string, fallback: boolean): boolean {
  const text = given(value);
  if (text === undefined) return fallback;
  if (["true", "yes", "1", "on"].includes(text.toLowerCase())) return true;
  if (["false", "no", "0", "off"].includes(text.toLowerCase())) return false;
  throw new Error(`"${name}" is "true" or "false", not "${text}".`);
}

/** A whole number from 1, up to `max` when there is one; `fallback` when left out. */
function parseCount(value: unknown, name: string, fallback: number, max?: number): number {
  const text = given(value);
  if (text === undefined) return fallback;
  const count = Number(text);
  if (!Number.isSafeInteger(count) || count < 1 || (max !== undefined && count > max)) {
    throw new Error(`"${name}" is a whole number ${max ? `from 1 to ${max}` : "from 1 up"}, not "${text}".`);
  }
  return count;
}

/** How many items to list: 1 to `MAX_ITEMS`, `DEFAULT_LIMIT` when left out. */
export const parseLimit = (value: unknown) => parseCount(value, "limit", DEFAULT_LIMIT, MAX_ITEMS);

/** Which page of the matches to list, from 1, the newest; 1 when left out. */
export const parsePage = (value: unknown) => parseCount(value, "page", 1);

/** Lowercase letters and digits, without a plural's final `s`: `Live Photos` and `live photo` meet. */
const base = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/s$/, "");

/** Words Ray may use for a media type besides its value and its title. */
const MEDIA_ALIASES: Record<string, MediaFilter> = {
  everything: "all",
  image: "photos",
  picture: "photos",
  movie: "videos",
  favourite: "favorites",
  slowmotion: "slomo",
};

/** A media type by its value (`screenshots`), its title (`Slo-mo`), singular or plural; undefined when left out. */
export function parseMediaType(value: unknown): MediaFilter | undefined {
  const text = given(value);
  if (text === undefined) return undefined;
  const wanted = base(text);
  const filter = MEDIA_FILTERS.find((filter) => base(filter.value) === wanted || base(filter.title) === wanted);
  const media = filter?.value ?? MEDIA_ALIASES[wanted];
  if (!media) {
    const values = MEDIA_FILTERS.map((filter) => filter.value).join(", ");
    throw new Error(`"${text}" is not a media type: use one of ${values}.`);
  }
  return media;
}

/** `YYYY-MM-DDTHH:MM` or `YYYY-MM-DD HH:MM:SS`, in local time. */
const LOCAL_TIME = /^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})[T ]([0-9]{1,2}):([0-9]{2})(?::([0-9]{2}))?$/;
/** An ISO 8601 time with its zone: `2026-12-10T18:00:00Z`, `2026-12-10T18:00+01:00`. */
const ZONED_TIME =
  /^([0-9]{4})-([0-9]{2})-([0-9]{2})T[0-9]{2}:[0-9]{2}(?::([0-9]{2})(\.[0-9]+)?)?(?:Z|[+-][0-9]{2}:?[0-9]{2})$/i;

/** How long a time written to the minute, the second or a fraction of one lasts, in milliseconds. */
const lasting = (seconds?: string, fraction?: string) =>
  fraction ? 10 ** Math.max(0, 4 - fraction.length) : seconds ? 1000 : 60_000;

/**
 * A date and time, local or with its zone, as the span it names: `18:00` the whole of that minute,
 * `18:00:30` that second. Undefined for anything else, or a day that isn't.
 */
function parseMoment(text: string): DateSpan | undefined {
  const span = (start: Date, length: number) => ({ start, end: new Date(start.getTime() + length) });
  const local = LOCAL_TIME.exec(text);
  if (local) {
    const [year, month, day, hours, minutes, seconds] = local.slice(1).map((part) => Number(part ?? 0));
    const moment = new Date(year, month - 1, day, hours, minutes, seconds);
    const real = moment.getMonth() === month - 1 && moment.getDate() === day;
    return real && hours < 24 && minutes < 60 && seconds < 60 ? span(moment, lasting(local[6])) : undefined;
  }
  const zoned = ZONED_TIME.exec(text);
  if (!zoned) return undefined;
  // The day as written, before the zone moves it: Date would read 30 February as 2 March.
  const [year, month, day] = zoned.slice(1, 4).map(Number);
  const written = new Date(Date.UTC(year, month - 1, day));
  const moment = new Date(text);
  const real = written.getUTCMonth() === month - 1 && written.getUTCDate() === day;
  return real && !Number.isNaN(moment.getTime()) ? span(moment, lasting(zoned[4], zoned[5])) : undefined;
}

/** What a `from` or `to` names: a year, month, day, minute or second, the whole of it. */
function parseWhen(value: string, name: string): DateSpan {
  const span = parseDateQuery(value) ?? parseMoment(value);
  if (span) return span;
  throw new Error(
    `"${name}" is a year (2026), a month (2026-07), a day (2026-07-01) or a day and time (2026-12-10T18:00) in the user's local time, not "${value}".`,
  );
}

/**
 * The span from `from` to `to`, both included to the precision given: a year, month or day up to
 * its end, a time up to the end of its minute, or of its second when it has seconds. Undefined
 * when neither is given; a side left out is open.
 */
export function parseTaken(from: unknown, to: unknown): Partial<DateSpan> | undefined {
  const start = given(from);
  const end = given(to);
  if (start === undefined && end === undefined) return undefined;
  const span = {
    start: start === undefined ? undefined : parseWhen(start, "from").start,
    end: end === undefined ? undefined : parseWhen(end, "to").end,
  };
  if (span.start && span.end && span.start >= span.end) {
    throw new Error(`"from" (${start}) is not before "to" (${end}): swap them.`);
  }
  return span;
}
