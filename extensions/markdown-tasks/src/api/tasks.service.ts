import { promises as fs } from "fs";
import path from "path";
import { DateTime } from "luxon";
import { ANY_MARKER, convertDates, dateToken, DateFormat, FIELDS, lineFormat, markerSource } from "./dateMarkers";
import type { DateField } from "./dateMarkers";
import { fenceTracker } from "./fence";
import { updateNote } from "./noteWrite";
import { parsedYAMLFrontmatter } from "./frontmatter";
import { getMarkdownFilePaths } from "./taskRoot";
import {
  hideGlobalFilter,
  loadObsidianGlobalFilter,
  ObsidianGlobalFilter,
  withGlobalFilter,
} from "./obsidianGlobalFilter";
import { ensureNote, insertTask, isOpenProject, ProjectQuery, resolveNote, TaskPosition } from "./captureTask.service";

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

/** Title without the `#waiting` tag, for display. */
export function withoutWaitingTag(title: string): string {
  return title.replace(new RegExp(WAITING_REGEX.source, "gi"), " ").replace(/\s+/g, " ").trim();
}

export interface MarkdownTask {
  /** Task text without the checkbox and date markers */
  title: string;
  /** Vault filter used to parse this task; kept for display and optimistic edits. */
  globalFilter?: ObsidianGlobalFilter;
  /** Exact line as read from disk, used to find the line again before writing */
  raw: string;
  line: number;
  status: TaskStatus;
  completed: boolean;
  /** Tagged #waiting: someone else has the ball */
  waiting: boolean;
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

function stripMarkers(text: string): string {
  return text.replace(new RegExp(`\\s*(?:${ANY_MARKER.source})`, "gu"), "").trim();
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

export function taskUrls(task: MarkdownTask): string[] {
  return [...new Set([task.title, ...task.children].join("\n").match(URL_REGEX) ?? [])];
}

type TaskTitle = Pick<MarkdownTask, "title" | "globalFilter">;

/** Title without the hidden filter, without changing the raw title used to identify the task. */
export function taskTitle(task: TaskTitle): string {
  return hideGlobalFilter(task.title, task.globalFilter);
}

/** Row title: a hidden-only title gets a label, and waiting tasks show an icon instead of their tag. */
export function displayTitle(task: TaskTitle & { waiting?: boolean }, hideWaiting = task.waiting): string {
  const title = taskTitle(task) || (task.title ? "Untitled Task" : "");
  return hideWaiting ? withoutWaitingTag(title) : title;
}

export function formattedTaskLink(task: TaskTitle, url: string): { html: string; text: string } {
  const title = displayTitle(task, false);
  return { html: `<a href="${url}" title="${title}">${title}</a>`, text: title };
}

function normalizeTaskTitle(title: string): string {
  return title.trim().replace(/\s*\n\s*/g, " ");
}

export function canSaveTaskTitle(task: TaskTitle, title: string): boolean {
  const next = normalizeTaskTitle(title);
  // Allow notes and dates to be edited on an already hidden-only task, without clearing a visible title.
  if (!next) return Boolean(task.title && !taskTitle(task));
  return !task.globalFilter?.hide || Boolean(hideGlobalFilter(stripMarkers(next), task.globalFilter));
}

function matchTaskLine(line: string, filter?: ObsidianGlobalFilter): RegExpMatchArray | null {
  const match = line.match(TASK_LINE);
  return match && (!filter || match[4].includes(filter.marker)) ? match : null;
}

/** Preserves the marker if a Raycast edit would otherwise make this cease to be a task. */
function preserveTaskFilter(line: string, filter?: ObsidianGlobalFilter): string {
  if (!filter) return line;
  const body = line.match(TASK_LINE)?.[4];
  if (body === undefined) return line;
  const marked = withGlobalFilter(body, filter);
  return body === marked ? line : `${line.slice(0, line.length - body.length).trimEnd()} ${marked}`;
}

/** Parses tasks out of one note's content, skipping code fences. */
export function parseTasks(
  content: string,
  relativePath: string,
  inProject: boolean,
  globalFilter?: ObsidianGlobalFilter
): MarkdownTask[] {
  const lines = content.split(/\r?\n/);
  const note = path.basename(relativePath, path.extname(relativePath));
  const tasks: MarkdownTask[] = [];
  const inCode = fenceTracker();
  lines.forEach((raw, line) => {
    if (inCode(raw)) return;
    const match = matchTaskLine(raw, globalFilter);
    if (!match) return;
    const body = match[4];
    const title = stripMarkers(body);
    if (!title) return;
    const char = match[3].toLowerCase();
    const status: TaskStatus = char === "x" ? "completed" : char === "-" ? "cancelled" : "open";
    tasks.push({
      title,
      globalFilter,
      raw,
      line,
      status,
      completed: status !== "open",
      waiting: hasWaitingTag(title),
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
      indent: indentWidth(raw),
    });
  });
  return tasks;
}

/**
 * The task as it will look after `edit` is written, for updating a list before the write finishes.
 * Re-parses the edited line so status and dates match what a reload would show.
 */
export function applyLineEdit(task: MarkdownTask, edit: (line: string) => string): MarkdownTask {
  const raw = preserveTaskFilter(edit(task.raw), task.globalFilter);
  const [parsed] = parseTasks(raw, task.relativePath, task.inProject, task.globalFilter);
  if (!parsed) return task;
  return { ...parsed, line: task.line, children: task.children, note: task.note, indent: task.indent };
}

/** Reads every task in the tasks folder. */
export async function scanTasks(
  rootPath: string,
  query: ProjectQuery,
  excludedFolders: string[] = []
): Promise<MarkdownTask[]> {
  const [files, globalFilter] = await Promise.all([
    getMarkdownFilePaths(rootPath, [...excludedFolders]),
    // Listing can fall back to plain Markdown; capture and bulk conversion must not.
    loadObsidianGlobalFilter(rootPath).catch(() => undefined),
  ]);
  const perFile = await Promise.all(
    files.map(async (file) => {
      const content = await fs.readFile(file, "utf8");
      if (!/\[[ xX-]\]/.test(content)) return [];
      const inProject = content.startsWith("---") && isOpenProject(parsedYAMLFrontmatter(content), query);
      return parseTasks(content, path.relative(rootPath, file), inProject, globalFilter);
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
 * Anytime shows every active task, including today's, overdue, and deadline-only ones.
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
  // Things: Anytime holds every active task; Inbox loses a task once it gets a When date (a deadline alone keeps it).
  if (list === "anytime") return isActive(task, now);
  if (list === "inbox") return task.relativePath === inbox && !whenOf(task) && !task.waiting;
  if (list === "waiting") return task.waiting;
  return true;
}

/** Open tasks in a list, overdue first, then by earliest date. Used by the widgets. */
export function listTasks(tasks: MarkdownTask[], list: TaskListName, inbox: string, now = today()): MarkdownTask[] {
  const overdueFirst = (t: MarkdownTask) => (groupOf(t, now) === "overdue" ? 0 : 1);
  return tasks
    .filter((t) => t.status === "open" && inList(t, list, inbox, now))
    .sort((a, b) => overdueFirst(a) - overdueFirst(b) || sortKey(a).localeCompare(sortKey(b)));
}

/** Earliest relevant date, for sorting upcoming tasks. */
export function sortKey(task: MarkdownTask): string {
  return [whenOf(task), task.due].filter(Boolean).sort()[0] ?? "9999-99-99";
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

/** Pure line edits, exported for tests. */
export const lineEdits = {
  complete(line: string, on = today()): string {
    return setMarker(setMarker(setStatusChar(line, "x"), "cancelled", null), "done", on, lineFormat(line));
  },
  cancel(line: string, on = today()): string {
    return setMarker(setMarker(setStatusChar(line, "-"), "done", null), "cancelled", on, lineFormat(line));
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
  /** Adds or removes the #waiting tag. Removing it also clears the follow-up date so the task is active again. */
  setWaiting(line: string, waiting: boolean, followUp?: Date | null): string {
    const match = line.match(TASK_LINE);
    if (!match) return line;
    const title = stripMarkers(match[4]);
    if (!waiting) return lineEdits.setWhen(lineEdits.setTitle(line, withoutWaitingTag(title)), null);
    const tagged = hasWaitingTag(title) ? line : lineEdits.setTitle(line, `${title} ${WAITING_TAG}`);
    return followUp === undefined ? tagged : lineEdits.setWhen(tagged, followUp);
  },
  /** Replaces the title text, keeping indent, status and markers. */
  setTitle(line: string, title: string, filter?: ObsidianGlobalFilter): string {
    const match = line.match(TASK_LINE);
    if (!match) return line;
    let nextTitle = normalizeTaskTitle(title);
    if (filter?.hide) {
      const original = stripMarkers(match[4]);
      const visible = hideGlobalFilter(original, filter);
      // A hidden standalone marker belongs to the task, not to the user's editable text.
      if (nextTitle === visible) return line;
      if (visible !== original && hideGlobalFilter(nextTitle, filter) === nextTitle) {
        nextTitle = `${filter.marker} ${nextTitle}`;
      }
    }
    const markers = [...match[4].matchAll(ANY_MARKER)].map((m) => m[0]).join(" ");
    return `${match[1]}${match[2]} [${match[3]}] ${nextTitle}${markers ? " " + markers : ""}`;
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
export function convertNoteDates(
  content: string,
  format: DateFormat,
  filter?: ObsidianGlobalFilter
): { content: string; tasks: number } {
  const inCode = fenceTracker();
  let tasks = 0;
  // Preserve separators with a filter; otherwise keep the legacy note-wide normalization.
  const eol = filter ? "" : content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(filter ? /(\r?\n)/ : /\r?\n/).map((line, i) => {
    if ((filter && i % 2) || inCode(line) || !matchTaskLine(line, filter)) return line;
    const converted = convertDates(line, format);
    if (converted === line || (filter && !matchTaskLine(converted, filter))) return line;
    tasks++;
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
  const filter = await loadObsidianGlobalFilter(rootPath);
  for (const file of await getMarkdownFilePaths(rootPath, [...excludedFolders])) {
    const content = await fs.readFile(file, "utf8");
    const result = convertNoteDates(content, format, filter);
    if (!result.tasks) continue;
    tasks += result.tasks;
    notes++;
    if (!dryRun) await updateNote(file, (current) => convertNoteDates(current, format, filter).content);
  }
  return { tasks, notes };
}

/** Re-reads a task after an edit: same line if it is still a task there, else the first task with the same title. */
export async function refetchTask(rootPath: string, task: MarkdownTask): Promise<MarkdownTask | undefined> {
  const file = await resolveNote(rootPath, task.relativePath);
  const tasks = parseTasks(await fs.readFile(file, "utf8"), task.relativePath, task.inProject, task.globalFilter);
  return tasks.find((t) => t.line === task.line) ?? tasks.find((t) => t.title === task.title);
}

/** Re-reads the note, finds the task's exact line (preferring its last known index), and rewrites it. */
export function editTaskLine(rootPath: string, task: MarkdownTask, edit: (line: string) => string): Promise<void> {
  return updateTaskNote(rootPath, task, (b) => {
    b.lines[b.start] = preserveTaskFilter(edit(b.lines[b.start]), task.globalFilter);
  });
}

/** Rewrites the whole block (task line + children). Return [] to delete it. */
export function editTaskBlock(
  rootPath: string,
  task: MarkdownTask,
  edit: (block: string[]) => string[]
): Promise<void> {
  return updateTaskNote(rootPath, task, (b) => {
    const block = edit(b.lines.slice(b.start, b.end));
    if (block.length) block[0] = preserveTaskFilter(block[0], task.globalFilter);
    b.lines.splice(b.start, b.end - b.start, ...block);
  });
}

export function deleteTask(rootPath: string, task: MarkdownTask) {
  return editTaskBlock(rootPath, task, () => []);
}

/**
 * Moves the task block to another note's tasks heading.
 * Writes the destination first so a failure can duplicate the task but never lose it, and removes
 * the source only if the block (task and children) is still exactly what was copied.
 */
export async function moveTask(
  rootPath: string,
  task: MarkdownTask,
  targetRelativePath: string,
  heading: string,
  position: TaskPosition
): Promise<void> {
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
  await updateNote(target, (content) => insertTask(content, dedented, heading, position));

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
}
