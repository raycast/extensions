import { addDays, isRealDay, weekday } from "./days";
import { type Area, AREAS, type DayKey, type TaskStatus, TASK_STATUSES } from "./model";

const WEEKDAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export const parseDay = (raw: string, today: DayKey): DayKey | null | undefined => {
  const t = raw.toLowerCase();
  if (t === "today" || t === "tod" || t === "now") return today;
  if (t === "tom" || t === "tmr" || t === "tomorrow") return addDays(today, 1);
  if (t === "inbox" || t === "none" || t === "someday") return null;
  // "fri", "thurs", "monday": three letters or more of a weekday, but not a word that only starts like one ("money").
  // "weds" is the one usual short form that is not the start of its name.
  if (t.length >= 3) {
    const idx = WEEKDAY_NAMES.findIndex((name) => name.startsWith(t === "weds" ? "wed" : t));
    if (idx >= 0) return addDays(today, (idx - weekday(today) + 7) % 7);
  }
  let m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if (m) {
    const date = `${m[3] ?? today.slice(0, 4)}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
    return isRealDay(date) ? date : undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return isRealDay(t) ? t : undefined;
  m = t.match(/^\+(\d+)d?$/);
  if (m) return addDays(today, Number(m[1]));
  return undefined;
};

// "~work", "~w", "~pers": any prefix of an area names it.
export const parseArea = (raw: string): Area | undefined => {
  const t = raw.toLowerCase();
  return t ? AREAS.find((a) => a.startsWith(t)) : undefined;
};

export interface ParsedLine {
  readonly title: string;
  readonly area: Area | undefined;
  readonly tags: ReadonlyArray<string>;
  readonly people: ReadonlyArray<string>;
  readonly day: DayKey | null | undefined;
  readonly status: TaskStatus | undefined;
}

const TAG = /^#[\p{L}\p{N}_\-/.]+$/u;
const PERSON = /^@[\p{L}\p{N}_\-.]+$/u;

// A word runs to the next whitespace outside backticks, so `code spans` stay whole.
const WORD = /(?:`[^`]*`|[^\s`]+|`)+/g;

export const parseLine = (input: string, today: DayKey): ParsedLine => {
  const tags: Array<string> = [];
  const people: Array<string> = [];
  const rest: Array<string> = [];
  let day: DayKey | null | undefined;
  let status: TaskStatus | undefined;
  let area: Area | undefined;
  for (const [w] of input.matchAll(WORD)) {
    if (w.includes("`")) {
      rest.push(w);
    } else if (TAG.test(w)) {
      const tag = w.toLowerCase();
      if (!tags.includes(tag)) tags.push(tag);
    } else if (PERSON.test(w)) {
      const person = w.toLowerCase();
      if (!people.includes(person)) people.push(person);
    } else if (w.length > 1 && w.startsWith("^")) {
      const d = parseDay(w.slice(1), today);
      if (d === undefined) rest.push(w);
      else day = d;
    } else if (w.length > 1 && w.startsWith("~") && parseArea(w.slice(1)) !== undefined) {
      area = parseArea(w.slice(1));
    } else if (w.length > 1 && w.startsWith("!") && TASK_STATUSES.includes(w.slice(1).toLowerCase() as TaskStatus)) {
      status = w.slice(1).toLowerCase() as TaskStatus;
    } else {
      rest.push(w);
    }
  }
  return { title: rest.join(" "), area, tags, people, day, status };
};

export type TokenSigil = "#" | "@" | "^" | "!" | "~";

export interface TokenAt {
  readonly sigil: TokenSigil;
  readonly query: string;
  readonly start: number;
  readonly end: number;
}

// The #, @, ^, ! or ~ token being typed at the caret, outside code spans.
export const tokenAt = (input: string, caret: number): TokenAt | undefined => {
  if ((input.slice(0, caret).match(/`/g) ?? []).length % 2 === 1) return undefined;
  const start = input.slice(0, caret).search(/\S*$/);
  const end = caret + input.slice(caret).search(/\s|$/);
  const sigil = input[start];
  if (sigil !== "#" && sigil !== "@" && sigil !== "^" && sigil !== "!" && sigil !== "~") return undefined;
  const query = input.slice(start + 1, end);
  if (/[`#@^!~]/.test(query)) return undefined;
  return { sigil, query, start, end };
};

export interface ParsedNote {
  readonly decisions: ReadonlyArray<string>;
  readonly actions: ReadonlyArray<string>;
  readonly tags: ReadonlyArray<string>;
  readonly people: ReadonlyArray<string>;
}

export const parseNote = (text: string, reference: DayKey): ParsedNote => {
  const decisions: Array<string> = [];
  const actions: Array<string> = [];
  const tags = new Set<string>();
  const people = new Set<string>();
  for (const line of text.split("\n")) {
    const decision = line.match(/^\s*!\s+(.+)/);
    if (decision?.[1]) {
      decisions.push(decision[1].trim());
      continue;
    }
    const action = line.match(/^\s*>\s+(.+)/);
    if (action?.[1]) {
      const raw = action[1].trim();
      if (parseLine(raw, reference).title) actions.push(raw);
    }
    for (const w of line.split(/\s+/)) {
      const clean = w.replace(/[,.;:)]+$/, "");
      if (TAG.test(clean)) tags.add(clean.toLowerCase());
      else if (PERSON.test(clean)) people.add(clean.toLowerCase());
    }
  }
  return { decisions, actions, tags: [...tags], people: [...people] };
};

/** Whether a filter keeps a single area (`~work`, `area:personal`), so a board built on it never shows the other. */
export const filterArea = (query: string): Area | undefined => {
  for (const tok of query.trim().toLowerCase().split(/\s+/)) {
    const area = tok.startsWith("~")
      ? parseArea(tok.slice(1))
      : tok.startsWith("area:")
        ? parseArea(tok.slice(5))
        : undefined;
    if (area) return area;
  }
  return undefined;
};

export interface TaskFilter {
  readonly title: string;
  readonly status: TaskStatus;
  readonly area: Area;
  readonly tags: ReadonlyArray<string>;
  readonly people: ReadonlyArray<string>;
}

export const matchesFilter = (task: TaskFilter, query: string): boolean => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return q.split(/\s+/).every((tok) => {
    if (tok.startsWith("#")) return task.tags.some((t) => t.startsWith(tok));
    if (tok.startsWith("@")) return task.people.some((p) => p.startsWith(tok));
    if (tok.startsWith("!")) return task.status.startsWith(tok.slice(1));
    if (tok.startsWith("~")) return task.area === parseArea(tok.slice(1));
    if (tok.startsWith("area:")) return task.area === parseArea(tok.slice(5));
    return (
      task.title.toLowerCase().includes(tok) ||
      task.tags.some((t) => t.includes(tok)) ||
      task.people.some((p) => p.includes(tok))
    );
  });
};
