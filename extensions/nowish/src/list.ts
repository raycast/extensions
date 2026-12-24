// The start list's logic, free of React and Raycast so it can be tested.

import type { Current, Suggestion } from "./cli";

/** A started activity that has run longer than this was already running. */
export const ALREADY_RUNNING_MS = 1500;

/** How many history rows show under the note lines (RECENT_WITH_NOTE in QuickInput.tsx). */
export const RECENT_WITH_NOTE = 3;

/**
 * A note line as the activity it starts: text and #tags. Mirrors `parseLine` in
 * apps/desktop/src/note.ts (which mirrors `tracker::parse_input`): a `#` right after an
 * ASCII letter or digit stays text ("C#"); "写报告#工作" has the tag 工作.
 */
export function parseLine(line: string): { text: string; tags: string[] } {
  const chars = Array.from(line);
  const tags: string[] = [];
  let text = "";
  let prev: string | null = null;
  const space = (c: string | undefined) => c !== undefined && /\s/.test(c);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1];
    const startsTag =
      c === "#" && !(prev !== null && /^[A-Za-z0-9]$/.test(prev)) && next !== undefined && !space(next) && next !== "#";
    if (!startsTag) {
      text += c;
      prev = c;
      continue;
    }
    let tag = "";
    while (i + 1 < chars.length && !space(chars[i + 1]) && chars[i + 1] !== "#") tag += chars[++i];
    if (!tags.includes(tag)) tags.push(tag);
    text += " ";
    prev = " ";
  }
  return { text: text.split(/\s+/).filter(Boolean).join(" "), tags };
}

/**
 * Whether a line is the activity running now: same text and the same tags (as a set;
 * tags are case-sensitive). Mirrors `isCurrentLine` in apps/desktop/src/note.ts.
 */
export function isCurrentLine(line: string, current: { text: string; tags: string[] } | null): boolean {
  if (!current) return false;
  const parsed = parseLine(line);
  if (parsed.text !== current.text || parsed.tags.length !== current.tags.length) return false;
  return parsed.tags.every((tag) => current.tags.includes(tag));
}

/** Whether `start` returned an activity that was already running before the call. */
export function wasAlreadyRunning(current: Current | null, nowMs: number): boolean {
  return !!current && nowMs - current.started_at > ALREADY_RUNNING_MS;
}

export type Row = {
  id: string;
  kind: "start" | "note" | "activity" | "tag";
  /** What starting it sends, or for a tag the text the search bar becomes. */
  value: string;
  /** The activity running now. */
  running: boolean;
};

export type Section = { title: string; rows: Row[] };

export type View = {
  sections: Section[];
  /** The "Now" row (running activity), only with an empty search bar. */
  now: boolean;
  /** Row to select; undefined leaves Raycast's default (first row). */
  selectedId: string | undefined;
};

export const START_ID = "start";
export const NOW_ID = "now";

function rowOf(s: Suggestion, current: Current | null): Row {
  const kind: Row["kind"] = s.kind === "note" ? "note" : s.kind === "tag" ? "tag" : "activity";
  return { id: `${kind}:${s.value}`, kind, value: s.value, running: kind !== "tag" && isCurrentLine(s.value, current) };
}

/**
 * The sections of the list. Typing: "Start" with what is typed, then the suggestions in
 * the order Nowish sent them, and no "Now" row. Empty: "Now", then "Note" and "Recent",
 * with the first note or recent row selected so Enter never stops the timer by accident.
 * With neither, "Now" is selected (`selectedId` is NOW_ID) and must not stop on Enter.
 */
export function buildView(
  input: string,
  current: Current | null,
  suggestions: Suggestion[],
  /** Whether the suggestions have arrived. Until then an empty search shows no "Now" row. */
  loaded = true,
): View {
  const typed = input.trim();
  if (!typed && !loaded) return { sections: [], now: false, selectedId: undefined };
  const rows = suggestions.map((s) => rowOf(s, current));
  if (typed) {
    const sections: Section[] = [
      { title: "Start", rows: [{ id: START_ID, kind: "start", value: typed, running: false }] },
    ];
    if (rows.length) sections.push({ title: "Suggestions", rows });
    return { sections, now: false, selectedId: START_ID };
  }
  const notes = rows.filter((r) => r.kind === "note");
  const seen = new Set(notes.map((r) => r.value));
  let recent = rows.filter((r) => r.kind === "activity" && !r.running && !seen.has(r.value));
  if (notes.length > 0) recent = recent.slice(0, RECENT_WITH_NOTE);
  const sections: Section[] = [];
  if (notes.length) sections.push({ title: "Note", rows: notes });
  if (recent.length) sections.push({ title: "Recent", rows: recent });
  const first = notes[0] ?? recent[0];
  return { sections, now: !!current, selectedId: first ? first.id : current ? NOW_ID : undefined };
}
