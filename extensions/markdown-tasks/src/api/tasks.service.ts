import { promises as fs } from "fs";
import path from "path";
import { DateTime } from "luxon";
import { ANY_MARKER, convertDates, dateToken, DateFormat, FIELDS, lineFormat, markerSource } from "./dateMarkers";
import type { DateField } from "./dateMarkers";
import { fenceTracker } from "./fence";
import {
  Priority,
  priorityRank,
  priorityStyle,
  priorityTokens,
  readPriority,
  setPriorityInBody,
  stripPriority,
} from "./priority";
import { hasTaskTag, hideTaskTag, withTaskTag } from "./taskTag";
import { updateNote } from "./noteWrite";
import { parsedYAMLFrontmatter } from "./frontmatter";
import { getMarkdownFilePaths } from "./taskRoot";
import { NotePlace, placeOf } from "./areas";
import {
  ensureNote,
  insertTaskAt,
  isOpenProject,
  ProjectQuery,
  resolveNote,
  TaskPosition,
} from "./captureTask.service";

const TASK_LINE = /^(\s*)([-*+]|\d+[.)])\s+\[([ xX-])\]\s?(.*)$/;
const URL_REGEX = /\b[a-zA-Z][a-zA-Z0-9.+-]+:\/\/[^\s)>\]]+/g;

export type TaskStatus = "open" | "completed" | "cancelled";

/** Waiting For: a plain `#waiting` tag in the title; the When date is the follow-up day. */
export const WAITING_TAG = "#waiting";
const WAITING_REGEX = /(^|\s)#waiting(?![\w/-])/i;

export function hasWaitingTag(title: string): boolean {
  return WAITING_REGEX.test(title);
}

/** Default follow-up: `days` from `from`, moved to Monday when it lands on a weekend. */
export function followUpDate(days: number, from: Date = new Date()): Date {
  const d = DateTime.fromJSDate(from).startOf("day").plus({ days });
  return (d.weekday > 5 ? d.plus({ days: 8 - d.weekday }) : d).toJSDate();
}

/** Title without the `#waiting` tag. */
export function withoutWaitingTag(title: string): string {
  return title.replace(new RegExp(WAITING_REGEX.source, "gi"), " ").replace(/\s+/g, " ").trim();
}

/** Doing: a plain `#doing` tag in the title marks the one task being worked on now. */
export const DOING_TAG = "#doing";
const DOING_REGEX = /(^|\s)#doing(?![\w/-])/i;

export function hasDoingTag(title: string): boolean {
  return DOING_REGEX.test(title);
}

export function withoutDoingTag(title: string): string {
  return title.replace(new RegExp(DOING_REGEX.source, "gi"), " ").replace(/\s+/g, " ").trim();
}

/** Title without the `#waiting` and `#doing` tags, for display; both are shown as icons instead. */
export function withoutStatusTags(title: string): string {
  return withoutDoingTag(withoutWaitingTag(title));
}

export interface MarkdownTask extends NotePlace {
  /** Task text without the checkbox and date markers */
  title: string;
  /** Exact line as read from disk, used to find the line again before writing */
  raw: string;
  line: number;
  status: TaskStatus;
  completed: boolean;
  /** Tagged #waiting: someone else has the ball */
  waiting: boolean;
  /** Tagged #doing: the task being worked on now */
  doing: boolean;
  priority?: Priority;
  start?: string;
  scheduled?: string;
  due?: string;
  created?: string;
  done?: string;
  cancelled?: string;
  /** Child lines (nested bullets / notes) exactly as on disk */
  children: string[];
  /** Folder-relative path of the note holding the task */
  relativePath: string;
  /** Note title (basename) */
  note: string;
  /** True when the note is a project per frontmatter */
  inProject: boolean;
  indent: number;
}

export function today(): string {
  return DateTime.now().toISODate() ?? "";
}

export function toISO(date: Date): string {
  return DateTime.fromJSDate(date).toISODate() ?? "";
}

function indentWidth(line: string): number {
  return (line.match(/^\s*/)?.[0] ?? "").replace(/\t/g, "    ").length;
}

function readMarker(text: string, field: DateField): string | undefined {
  const match = text.match(new RegExp(markerSource(field), "u"));
  return match?.[1] ?? match?.[2];
}

export function stripMarkers(text: string): string {
  return stripPriority(text.replace(new RegExp(`\\s*(?:${ANY_MARKER.source})`, "gu"), ""));
}

/** Index one past the last child line of the item at `index` (lines indented deeper, no blank lines). */
function blockEnd(lines: string[], index: number): number {
  const base = indentWidth(lines[index]);
  let end = index + 1;
  while (end < lines.length && lines[end].trim() !== "" && indentWidth(lines[end]) > base) end++;
  return end;
}

/** Child lines as plain notes: one indent level removed, leading bullet dropped. */
export function childNotes(task: Pick<MarkdownTask, "children" | "indent">): string[] {
  if (task.children.length === 0) return [];
  const minIndent = Math.min(...task.children.map(indentWidth));
  return task.children.map((l) => {
    const extra = " ".repeat(Math.max(0, indentWidth(l) - minIndent));
    return extra + l.trim().replace(/^[-*+]\s+/, "");
  });
}

/** The whole task as Markdown for pasting elsewhere: title, full notes and subtasks, then area, project and deadline. */
export function taskMarkdown(task: MarkdownTask): string {
  const minIndent = Math.min(...task.children.map(indentWidth));
  const notes = task.children.map((l) => " ".repeat(indentWidth(l) - minIndent) + l.trim()).join("\n");
  const context = [
    task.area ? `Area: ${task.area}` : "",
    task.inProject ? `Project: ${task.note}` : "",
    task.due ? `Deadline: ${task.due}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return [withoutStatusTags(task.title), notes, context].filter(Boolean).join("\n\n");
}

export function taskUrls(task: MarkdownTask): string[] {
  return [...new Set([task.title, ...task.children].join("\n").match(URL_REGEX) ?? [])];
}

/** Parses tasks out of one note's content, skipping code fences. */
export function parseTasks(
  content: string,
  relativePath: string,
  inProject: boolean,
  place: NotePlace = {}
): MarkdownTask[] {
  const lines = content.split(/\r?\n/);
  const note = path.basename(relativePath, path.extname(relativePath));
  const tasks: MarkdownTask[] = [];
  const inCode = fenceTracker();
  lines.forEach((raw, line) => {
    if (inCode(raw)) return;
    const match = raw.match(TASK_LINE);
    if (!match) return;
    const body = match[4];
    if (!hasTaskTag(body)) return;
    const fullTitle = stripMarkers(body);
    const title = hideTaskTag(fullTitle);
    if (!title) return;
    const char = match[3].toLowerCase();
    const status: TaskStatus = char === "x" ? "completed" : char === "-" ? "cancelled" : "open";
    tasks.push({
      title,
      raw,
      line,
      status,
      completed: status !== "open",
      // From the full title: a hidden task tag must not change which list the task is in.
      waiting: hasWaitingTag(fullTitle),
      doing: hasDoingTag(fullTitle),
      priority: readPriority(body),
      start: readMarker(body, "start"),
      scheduled: readMarker(body, "scheduled"),
      due: readMarker(body, "due"),
      created: readMarker(body, "created"),
      done: readMarker(body, "done"),
      cancelled: readMarker(body, "cancelled"),
      children: lines.slice(line + 1, blockEnd(lines, line)),
      relativePath,
      note,
      inProject,
      ...place,
      indent: indentWidth(raw),
    });
  });
  return tasks;
}

/** The area part of a task, for re-parsing it: a line alone doesn't say which note it came from. */
function placeOfTask({ area, areaNote }: MarkdownTask): NotePlace {
  return { area, areaNote };
}

/**
 * The task as it will look after `edit` is written, for updating a list before the write finishes.
 * Re-parses the edited line so status and dates match what a reload would show.
 */
export function applyLineEdit(task: MarkdownTask, edit: (line: string) => string): MarkdownTask {
  const raw = edit(task.raw);
  const [parsed] = parseTasks(raw, task.relativePath, task.inProject, placeOfTask(task));
  if (!parsed) return task;
  return { ...parsed, line: task.line, children: task.children, note: task.note, indent: task.indent };
}

/** Reads every task in the tasks folder. */
export async function scanTasks(
  rootPath: string,
  query: ProjectQuery,
  excludedFolders: string[] = []
): Promise<MarkdownTask[]> {
  const files = await getMarkdownFilePaths(rootPath, [...excludedFolders]);
  const perFile = await Promise.all(
    files.map(async (file) => {
      const content = await fs.readFile(file, "utf8");
      if (!/\[[ xX-]\]/.test(content)) return [];
      const relativePath = path.relative(rootPath, file);
      const frontmatter = content.startsWith("---") ? parsedYAMLFrontmatter(content) : undefined;
      const place = placeOf(frontmatter, relativePath, query);
      return parseTasks(content, relativePath, isOpenProject(frontmatter, query), place);
    })
  );
  return perFile.flat();
}

/** Things' "When": the scheduled date wins; the start date is read for older tasks. */
export function whenOf(task: Pick<MarkdownTask, "scheduled" | "start">): string | undefined {
  return task.scheduled ?? task.start;
}

export type TaskGroup = "overdue" | "today" | "upcoming" | "anytime";

/** Things-style buckets: overdue (due passed), today (start/scheduled reached or due today), upcoming, anytime. */
export function groupOf(task: MarkdownTask, now = today()): TaskGroup {
  const start = whenOf(task);
  if (task.due && task.due < now) return "overdue";
  if (task.due === now || (start && start <= now)) return "today";
  if (start || task.due) return "upcoming";
  return "anytime";
}

/**
 * Things' "active": available to work on now, i.e. no future When date.
 * Anytime shows every active task outside the Inbox, including today's, overdue, and deadline-only ones.
 * A waiting task only becomes active on its follow-up (When) date; without one it stays in Waiting For.
 */
export function isActive(task: MarkdownTask, now = today()): boolean {
  const when = whenOf(task);
  if (task.waiting) return !!when && when <= now;
  return !(when && when > now);
}

export type TaskListName = "today" | "upcoming" | "anytime" | "inbox" | "waiting" | "all";

/** Whether an open task belongs in a Things-style list. */
export function inList(task: MarkdownTask, list: TaskListName, inbox: string, now = today()): boolean {
  const group = groupOf(task, now);
  if (list === "today") return group === "today" || group === "overdue";
  if (list === "upcoming") return group === "upcoming";
  // Things: Inbox loses a task once it gets a When date (a deadline alone keeps it).
  const inInbox = task.relativePath === inbox && !whenOf(task) && !task.waiting;
  if (list === "inbox") return inInbox;
  // Anytime holds every active task that has left the Inbox.
  if (list === "anytime") return isActive(task, now) && !inInbox;
  if (list === "waiting") return task.waiting;
  return true;
}

/** Open tasks being worked on now (normally one), highest priority first. */
export function doingTasks(tasks: MarkdownTask[]): MarkdownTask[] {
  return tasks.filter((t) => t.status === "open" && t.doing).sort(comparePriorityFirst);
}

/** Open tasks in a list, overdue first, then by earliest date. Used by the widgets. */
export function listTasks(tasks: MarkdownTask[], list: TaskListName, inbox: string, now = today()): MarkdownTask[] {
  const overdueFirst = (t: MarkdownTask) => (groupOf(t, now) === "overdue" ? 0 : 1);
  return tasks
    .filter((t) => t.status === "open" && inList(t, list, inbox, now))
    .sort(
      (a, b) =>
        overdueFirst(a) - overdueFirst(b) || (sortsByPriority(list) ? comparePriorityFirst(a, b) : compareTasks(a, b))
    );
}

/** Earliest relevant date, for sorting upcoming tasks. */
export function sortKey(task: MarkdownTask): string {
  return [whenOf(task), task.due].filter(Boolean).sort()[0] ?? "9999-99-99";
}

/** Earliest date first; on the same date (or none), higher priority first. */
export function compareTasks(a: MarkdownTask, b: MarkdownTask): number {
  return sortKey(a).localeCompare(sortKey(b)) || priorityRank(a.priority) - priorityRank(b.priority);
}

/** Higher priority first, then earliest date. Used inside the groups of Today, Anytime, Inbox and All. */
export function comparePriorityFirst(a: MarkdownTask, b: MarkdownTask): number {
  return priorityRank(a.priority) - priorityRank(b.priority) || sortKey(a).localeCompare(sortKey(b));
}

/** Lists whose groups are ordered by priority; Upcoming and Waiting For stay in date order. */
export function sortsByPriority(list: TaskListName): boolean {
  return list !== "upcoming" && list !== "waiting";
}

/** True when the task was completed or cancelled today. */
export function closedToday(task: MarkdownTask, now = today()): boolean {
  return (task.status === "completed" && task.done === now) || (task.status === "cancelled" && task.cancelled === now);
}

function setMarker(line: string, field: DateField, value: string | null, format = lineFormat(line)): string {
  const without = line.replace(new RegExp(`\\s*${markerSource(field)}`, "u"), "");
  if (!value) return without;
  // Keep canonical order: start, scheduled, due, then created/done/cancelled.
  const idx = FIELDS.slice(FIELDS.indexOf(field) + 1)
    .map((f) => without.search(new RegExp(`\\s*${markerSource(f)}`, "u")))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  const token = ` ${dateToken(field, value, format)}`;
  return idx === undefined ? without.trimEnd() + token : without.slice(0, idx) + token + without.slice(idx);
}

function setStatusChar(line: string, char: " " | "x" | "-"): string {
  return line.replace(/\[[ xX-]\]/, `[${char}]`);
}

/** The line with `#doing` removed from its title; unchanged when it has none. */
function clearDoing(line: string): string {
  const match = line.match(TASK_LINE);
  if (!match) return line;
  const title = stripMarkers(match[4]);
  return hasDoingTag(title) ? lineEdits.setTitle(line, withoutDoingTag(title)) : line;
}

/** Pure line edits, exported for tests. */
export const lineEdits = {
  /** Completing or cancelling also stops doing the task, so a closed task never stays "now". */
  complete(line: string, on = today()): string {
    return setMarker(setMarker(setStatusChar(clearDoing(line), "x"), "cancelled", null), "done", on, lineFormat(line));
  },
  cancel(line: string, on = today()): string {
    return setMarker(setMarker(setStatusChar(clearDoing(line), "-"), "done", null), "cancelled", on, lineFormat(line));
  },
  reopen(line: string): string {
    return setMarker(setMarker(setStatusChar(line, " "), "done", null), "cancelled", null);
  },
  setDate(line: string, field: "start" | "due", date: Date | null, format = lineFormat(line)): string {
    return setMarker(line, field, date ? toISO(date) : null, format);
  },
  /** Sets Things' "When" as the scheduled date, clearing any older start date so the two never disagree. */
  setWhen(line: string, date: Date | null): string {
    return setMarker(setMarker(line, "start", null), "scheduled", date ? toISO(date) : null, lineFormat(line));
  },
  /**
   * Adds or removes the #waiting tag. Removing it also clears the follow-up date so the task is active again.
   * Waiting and doing exclude each other: waiting on someone else stops doing the task.
   */
  setWaiting(line: string, waiting: boolean, followUp?: Date | null): string {
    const match = line.match(TASK_LINE);
    if (!match) return line;
    const title = stripMarkers(match[4]);
    if (!waiting) return lineEdits.setWhen(lineEdits.setTitle(line, withoutWaitingTag(title)), null);
    const plain = withoutDoingTag(title);
    const tagged =
      hasWaitingTag(title) && plain === title
        ? line
        : lineEdits.setTitle(line, `${withoutWaitingTag(plain)} ${WAITING_TAG}`);
    return followUp === undefined ? tagged : lineEdits.setWhen(tagged, followUp);
  },
  /**
   * Adds or removes the #doing tag. Doing a waiting task stops waiting (and clears its follow-up date).
   * Only edits this line: use startDoing to keep a single doing task across notes.
   */
  setDoing(line: string, doing: boolean): string {
    const match = line.match(TASK_LINE);
    if (!match) return line;
    if (!doing) return clearDoing(line);
    const title = stripMarkers(match[4]);
    const active = hasWaitingTag(title) ? lineEdits.setWaiting(line, false) : line;
    const current = stripMarkers(active.match(TASK_LINE)?.[4] ?? "");
    return hasDoingTag(current) ? active : lineEdits.setTitle(active, `${current} ${DOING_TAG}`);
  },
  /** Replaces the title text, keeping indent, status, priority, markers and the task tag. */
  setTitle(line: string, title: string): string {
    const match = line.match(TASK_LINE);
    if (!match) return line;
    const markers = [...match[4].matchAll(ANY_MARKER)].map((m) => m[0]).join(" ");
    // The tag may be hidden from the edited title; keep it so the task stays a task.
    const text = withTaskTag(stripPriority(title.trim().replace(/\s*\n\s*/g, " ")));
    // The priority is kept exactly as written, e.g. `(Q)` or `(priority:: HIGH)`.
    const { prefix, tokens } = priorityTokens(match[4]);
    const trailing = [...tokens, markers].filter(Boolean).join(" ");
    return `${match[1]}${match[2]} [${match[3]}] ${prefix}${text}${trailing ? " " + trailing : ""}`;
  },
  /** Sets or clears the priority, in the format the line already uses (else the preference). */
  setPriority(line: string, priority: Priority | null, format?: ReturnType<typeof priorityStyle>): string {
    const match = line.match(TASK_LINE);
    if (!match || readPriority(match[4]) === (priority ?? undefined)) return line;
    const body = setPriorityInBody(match[4], priority, new RegExp(ANY_MARKER.source, "u"), format);
    return `${match[1]}${match[2]} [${match[3]}] ${body}`;
  },
};

/** Builds child lines for notes text, indented one level under a task at `indent`. */
export function notesToChildren(notes: string, taskLine: string): string[] {
  const prefix = (taskLine.match(/^\s*/)?.[0] ?? "") + "\t";
  return notes
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "")
    .map((l) => {
      const lead = l.match(/^\s*/)?.[0] ?? "";
      const text = l.trim();
      const bullet = /^([-*+]|\d+[.)])\s/.test(text) ? text : `- ${text}`;
      return prefix + lead.replace(/ {4}/g, "\t") + bullet;
    });
}

interface LocatedBlock {
  lines: string[];
  eol: string;
  start: number;
  end: number;
}

function locate(content: string, task: MarkdownTask): LocatedBlock {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const start = lines[task.line] === task.raw ? task.line : lines.indexOf(task.raw);
  if (start === -1) throw new Error("Task changed on disk. Refresh and try again.");
  return { lines, eol, start, end: blockEnd(lines, start) };
}

/** Finds the task's block in its note and rewrites the note with `edit`'s changes to the located lines. */
async function updateTaskNote(rootPath: string, task: MarkdownTask, edit: (b: LocatedBlock) => void): Promise<void> {
  const file = await resolveNote(rootPath, task.relativePath);
  await updateNote(file, (content) => {
    const b = locate(content, task);
    edit(b);
    return b.lines.join(b.eol);
  });
}

/** A note's content with every task's dates rewritten in `format`, and how many tasks changed. */
export function convertNoteDates(content: string, format: DateFormat): { content: string; tasks: number } {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const inCode = fenceTracker();
  let tasks = 0;
  const lines = content.split(/\r?\n/).map((line) => {
    const body = inCode(line) ? undefined : line.match(TASK_LINE)?.[4];
    if (body === undefined || !hasTaskTag(body)) return line;
    const converted = convertDates(line, format);
    if (converted !== line) tasks++;
    return converted;
  });
  return { content: lines.join(eol), tasks };
}

/**
 * Rewrites the dates of every task in the folder in `format`. With `dryRun`, only counts.
 * Each note is written through its lock, so callers can wrap this in withUndo.
 */
export async function convertAllDates(
  rootPath: string,
  format: DateFormat,
  excludedFolders: string[] = [],
  dryRun = false
): Promise<{ tasks: number; notes: number }> {
  let tasks = 0;
  let notes = 0;
  for (const file of await getMarkdownFilePaths(rootPath, [...excludedFolders])) {
    const content = await fs.readFile(file, "utf8");
    const result = convertNoteDates(content, format);
    if (!result.tasks) continue;
    tasks += result.tasks;
    notes++;
    if (!dryRun) await updateNote(file, (current) => convertNoteDates(current, format).content);
  }
  return { tasks, notes };
}

/** Re-reads a task after an edit: same line if it is still a task there, else the first task with the same title. */
export async function refetchTask(rootPath: string, task: MarkdownTask): Promise<MarkdownTask | undefined> {
  const file = await resolveNote(rootPath, task.relativePath);
  const tasks = parseTasks(await fs.readFile(file, "utf8"), task.relativePath, task.inProject, placeOfTask(task));
  return tasks.find((t) => t.line === task.line) ?? tasks.find((t) => t.title === task.title);
}

/** Re-reads the note, finds the task's exact line (preferring its last known index), and rewrites it. */
export function editTaskLine(rootPath: string, task: MarkdownTask, edit: (line: string) => string): Promise<void> {
  return updateTaskNote(rootPath, task, (b) => {
    b.lines[b.start] = edit(b.lines[b.start]);
  });
}

/** Rewrites the whole block (task line + children). Return [] to delete it. */
export function editTaskBlock(
  rootPath: string,
  task: MarkdownTask,
  edit: (block: string[]) => string[]
): Promise<void> {
  return updateTaskNote(rootPath, task, (b) => {
    b.lines.splice(b.start, b.end - b.start, ...edit(b.lines.slice(b.start, b.end)));
  });
}

export function deleteTask(rootPath: string, task: MarkdownTask) {
  return editTaskBlock(rootPath, task, () => []);
}

/** A task's lines and where they were written. */
export interface PlacedBlock {
  line: number;
  block: string[];
}

/**
 * Moves the task block to another note's tasks heading.
 * Writes the destination first so a failure can duplicate the task but never lose it, and removes
 * the source only if the block (task and children) is still exactly what was copied.
 * Returns the block as written and its line in the destination.
 */
export async function moveTask(
  rootPath: string,
  task: MarkdownTask,
  targetRelativePath: string,
  heading: string,
  position: TaskPosition
): Promise<PlacedBlock> {
  if (path.normalize(targetRelativePath) === path.normalize(task.relativePath)) {
    throw new Error("Task is already in that note.");
  }
  const source = await resolveNote(rootPath, task.relativePath);
  const b = locate(await fs.readFile(source, "utf8"), task);
  const block = b.lines.slice(b.start, b.end);
  const strip = block[0].match(/^\s*/)?.[0] ?? "";
  const dedented = block.map((l) => (l.startsWith(strip) ? l.slice(strip.length) : l.trimStart())).join("\n");

  // The Inbox may not exist yet in a new folder; other destinations are existing project notes.
  await ensureNote(rootPath, targetRelativePath);
  const target = await resolveNote(rootPath, targetRelativePath);
  let line = -1;
  await updateNote(target, (content) => {
    const inserted = insertTaskAt(content, dedented, heading, position);
    line = inserted.line;
    return inserted.content;
  });

  const duplicated = new Error(`Task changed while moving, so it is now in both notes. Check ${task.note}.`);
  await updateNote(source, (content) => {
    let again: LocatedBlock;
    try {
      again = locate(content, task);
    } catch {
      throw duplicated;
    }
    const current = again.lines.slice(again.start, again.end);
    if (current.length !== block.length || current.some((l, i) => l !== block[i])) throw duplicated;
    again.lines.splice(again.start, again.end - again.start);
    return again.lines.join(again.eol);
  });
  return { line, block: dedented.split("\n") };
}
