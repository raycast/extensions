/** Lowercase text without accents, so that "jose" finds "José". */
export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export type TextField = "any" | "from" | "to" | "cc" | "subject";
/** One part of a search. `value` is normalized; `after` and `before` carry `time` in milliseconds. */
export type Term =
  | { field: TextField | "in" | "account"; value: string; negate: boolean }
  | { field: "has"; negate: boolean }
  | { field: "after" | "before"; time: number; negate: boolean };

const TEXT_KEYS = ["from", "to", "cc", "subject"];
const UNITS: Record<string, (date: Date, n: number) => void> = {
  d: (date, n) => date.setDate(date.getDate() - n),
  w: (date, n) => date.setDate(date.getDate() - 7 * n),
  m: (date, n) => date.setMonth(date.getMonth() - n),
  y: (date, n) => date.setFullYear(date.getFullYear() - n),
};

/** The start of `YYYY`, `YYYY-MM` or `YYYY-MM-DD` in local time. */
function startOf(value: string): number | undefined {
  const match = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(value);
  return match ? new Date(+match[1], match[2] ? +match[2] - 1 : 0, match[3] ? +match[3] : 1).getTime() : undefined;
}

/** `now` minus `<n>d`, `<n>w`, `<n>m` or `<n>y`. */
function ago(value: string, now: number): number | undefined {
  const match = /^(\d+)([dwmy])$/.exec(value);
  if (!match) return undefined;
  const date = new Date(now);
  UNITS[match[2]](date, +match[1]);
  return date.getTime();
}

/** The keyword part of a token, or undefined when the key is unknown or the value does not parse. */
function keyword(key: string, value: string, negate: boolean, now: number): Term | undefined {
  if (TEXT_KEYS.includes(key) || key === "in" || key === "account") {
    return value ? { field: key as TextField, value: normalize(value), negate } : undefined;
  }
  if (key === "has") return /^attachments?$/i.test(value) ? { field: "has", negate } : undefined;
  const time =
    key === "after" || key === "before"
      ? startOf(value)
      : key === "newer_than" || key === "older_than"
        ? ago(value, now)
        : undefined;
  if (time === undefined) return undefined;
  return { field: key === "after" || key === "newer_than" ? "after" : "before", time, negate };
}

/**
 * Splits a search into terms: words, "quoted phrases" and `key:value` keywords (`key:"with spaces"`), each optionally
 * with a leading minus to exclude it. An unknown key or a value that does not parse is plain text.
 */
export function parseQuery(text: string, now = Date.now()): Term[] {
  const terms: Term[] = [];
  for (const match of text.matchAll(/(-?)(?:([a-z_]+):)?(?:"([^"]*)"?|(\S+))/gi)) {
    const [raw, minus, key, quoted, bare] = match;
    const negate = minus === "-";
    const found = key ? keyword(key.toLowerCase(), quoted ?? bare, negate, now) : undefined;
    const value = normalize(key && !found ? raw.slice(minus.length).replace(/"/g, "") : (quoted ?? bare)).trim();
    if (found) terms.push(found);
    else if (value) terms.push({ field: "any", value, negate });
  }
  return terms;
}
