/**
 * Task priority, in three formats that are always read:
 * - Obsidian Tasks emoji: `🔺 ⏫ 🔼 🔽 ⏬` (highest to lowest)
 * - Obsidian Tasks inline field: `[priority:: high]`
 * - todo.txt: `(A) ` at the start of the task text; A to E map highest to lowest, F to Z read as lowest
 */
export const PRIORITIES = ["highest", "high", "medium", "low", "lowest"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** How new priorities are written (a stored preference value). A task keeps the format it already uses. */
export type PriorityFormat = "emoji" | "dataview" | "todotxt";
let writeFormat: PriorityFormat = "emoji";

export function setPriorityFormat(format: PriorityFormat): void {
  writeFormat = format;
}

export const PRIORITY_EMOJI: Record<Priority, string> = {
  highest: "🔺",
  high: "⏫",
  medium: "🔼",
  low: "🔽",
  lowest: "⏬",
};
const LETTERS: Record<Priority, string> = { highest: "A", high: "B", medium: "C", low: "D", lowest: "E" };

const EMOJI_SOURCE = `(?:${Object.values(PRIORITY_EMOJI).join("|")})\\uFE0F?`;
const FIELD_SOURCE = `[\\[(]\\s*priority::\\s*(${PRIORITIES.join("|")})\\s*[\\])]`;
/** An Obsidian Tasks priority (emoji or inline field) anywhere in the text, with the space before it. */
const TASKS_PRIORITY = new RegExp(`\\s*(?:${EMOJI_SOURCE}|${FIELD_SOURCE})`, "giu");
/** A todo.txt priority: uppercase letter in parentheses, first in the text, then a space. */
const TODO_PRIORITY = /^\(([A-Z])\) +/;

export function isPriority(value: unknown): value is Priority {
  return typeof value === "string" && (PRIORITIES as readonly string[]).includes(value);
}

function fromLetter(letter: string): Priority {
  return PRIORITIES[Math.min(letter.charCodeAt(0) - 65, PRIORITIES.length - 1)];
}

/** The priority in a task's text (after the checkbox), if any. */
export function readPriority(body: string): Priority | undefined {
  const todo = body.match(TODO_PRIORITY);
  if (todo) return fromLetter(todo[1]);
  const field = body.match(new RegExp(FIELD_SOURCE, "iu"));
  if (field) return field[1].toLowerCase() as Priority;
  const emoji = body.match(new RegExp(EMOJI_SOURCE, "u"))?.[0].replace("\uFE0F", "");
  return PRIORITIES.find((p) => PRIORITY_EMOJI[p] === emoji);
}

/** The text without any priority token. */
export function stripPriority(body: string): string {
  return body.replace(TODO_PRIORITY, "").replace(TASKS_PRIORITY, "").trim();
}

/** The priority tokens exactly as written: a todo.txt prefix (with its space) and any Obsidian Tasks tokens. */
export function priorityTokens(body: string): { prefix: string; tokens: string[] } {
  const prefix = body.match(TODO_PRIORITY)?.[0] ?? "";
  const tokens = [...body.slice(prefix.length).matchAll(TASKS_PRIORITY)].map((m) => m[0].trim());
  return { prefix, tokens };
}

/** The format a task's text already uses for its priority, so an edit keeps it. */
export function priorityStyle(body: string): PriorityFormat | undefined {
  if (TODO_PRIORITY.test(body)) return "todotxt";
  if (new RegExp(FIELD_SOURCE, "iu").test(body)) return "dataview";
  return new RegExp(EMOJI_SOURCE, "u").test(body) ? "emoji" : undefined;
}

/** The token for `priority`, e.g. `⏫`, `[priority:: high]` or `(B)`. */
export function priorityToken(priority: Priority, format: PriorityFormat = writeFormat): string {
  if (format === "todotxt") return `(${LETTERS[priority]})`;
  return format === "dataview" ? `[priority:: ${priority}]` : PRIORITY_EMOJI[priority];
}

/**
 * Sets the priority on a task's text (everything after `- [ ] `), keeping the format it already uses.
 * An Obsidian Tasks priority goes just before the first date marker (`firstMarker`), as the plugin writes it.
 */
export function setPriorityInBody(
  body: string,
  priority: Priority | null,
  firstMarker: RegExp,
  format: PriorityFormat = priorityStyle(body) ?? writeFormat
): string {
  const without = stripPriority(body);
  if (!priority) return without;
  const token = priorityToken(priority, format);
  if (format === "todotxt") return `${token} ${without}`;
  const idx = without.search(firstMarker);
  if (idx < 0) return `${without} ${token}`;
  return `${without.slice(0, idx).trimEnd()} ${token} ${without.slice(idx).trimStart()}`;
}

/** Sort rank, highest first. No priority sits between medium and low, as in Obsidian Tasks. */
export function priorityRank(priority?: Priority): number {
  return priority ? [0, 1, 2, 4, 5][PRIORITIES.indexOf(priority)] : 3;
}
