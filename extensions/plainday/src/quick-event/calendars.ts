import type { CalendarItem } from "../types";
import { slugify } from "./parse";

/** Which calendar a `/token` in New Event means. No Raycast imports, so it can be tested with plain Node. */

export interface Choice {
  cal: CalendarItem;
  slug: string;
}

function countOf(names: string[]): Map<string, number> {
  const count = new Map<string, number>();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  return count;
}

/**
 * Writable calendars with a unique /slug each: the title, plus the account when titles repeat, plus a number
 * when that repeats too. A title with no Latin letters or digits is "calendar".
 */
export function choicesFor(calendars: CalendarItem[]): Choice[] {
  const writable = calendars.filter((c) => c.writable !== false);
  const titles = countOf(writable.map((c) => slugify(c.title)));
  const named = writable.map((cal) => {
    const title = slugify(cal.title);
    const base = title || "calendar";
    const repeats = (titles.get(base) ?? 0) > 1;
    return { cal, title, repeats, name: repeats ? `${base}-${slugify(cal.source)}` : base };
  });
  const names = countOf(named.map((n) => n.name));

  // Names nothing else has are claimed first, so numbering the others never changes one people already type.
  // Then a calendar's own title, ahead of a name made up for another: a real "Calendar" stays /calendar.
  const slugs = new Map<CalendarItem, string>();
  const taken = new Set<string>();
  const rest: typeof named = [];
  const claim = (cal: CalendarItem, slug: string) => {
    slugs.set(cal, slug);
    taken.add(slug);
  };
  for (const n of named) {
    if (names.get(n.name) === 1 || (n.title && !n.repeats)) claim(n.cal, n.name);
    else rest.push(n);
  }

  // By ID, so a number means the same calendar whatever order they're listed in
  rest.sort((a, b) => (a.cal.id < b.cal.id ? -1 : a.cal.id > b.cal.id ? 1 : 0));
  for (const { cal, title } of rest) {
    const account = title && slugify(cal.source);
    const base = account ? `${title}-${account}` : title || "calendar";
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    claim(cal, slug);
  }
  return writable.map((cal) => ({ cal, slug: slugs.get(cal) as string }));
}

/** Exact slug, else the one slug starting with the token, else the one with a word starting with it. */
export function resolveToken(token: string, choices: Choice[]): { choice?: Choice; matches: Choice[] } {
  const exact = choices.find((c) => c.slug === token);
  if (exact) return { choice: exact, matches: [exact] };
  const prefix = choices.filter((c) => c.slug.startsWith(token));
  if (prefix.length) return { choice: prefix.length === 1 ? prefix[0] : undefined, matches: prefix };
  const word = choices.filter((c) => c.slug.split("-").some((w) => w.startsWith(token)));
  return { choice: word.length === 1 ? word[0] : undefined, matches: word };
}
