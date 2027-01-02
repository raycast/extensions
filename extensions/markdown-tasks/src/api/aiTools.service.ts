import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { DateTime } from "luxon";
import { Area, areaFor, areaKey, inArea, placeOf, withAreaNames } from "./areas";
import { createProject, ensureArea, isOpenProject, Project, resolveNote } from "./captureTask.service";
import { completeFocusFor, FOCUS_STILL_RUNNING } from "./focus";
import { parsedYAMLFrontmatter } from "./frontmatter";
import { openTarget } from "./opener";
import { isPriority, Priority, PRIORITIES, priorityRank } from "./priority";
import {
  applyWaitingDefault,
  buildProjectContext,
  DraftTask,
  findProject,
  newDraftId,
  saveDrafts,
} from "./drafts.service";
import { TaskRoot } from "./taskRoot";
import { withTaskTag } from "./taskTag";
import { getTaskRoot, getTaskSettings, loadPlaces, loadTasks, TaskSettings } from "./taskSettings";
import {
  childNotes,
  doingTasks,
  editTaskBlock,
  editTaskLine,
  followUpDate,
  groupOf,
  hasWaitingTag,
  inList,
  lineEdits,
  MarkdownTask,
  moveTask,
  notesToChildren,
  PlacedBlock,
  parseTasks,
  compareTasks,
  TaskStatus,
  toISO,
  today,
  whenOf,
  withoutStatusTags,
  WAITING_TAG,
  DOING_TAG,
  hasDoingTag,
} from "./tasks.service";

/** Context every tool needs: settings applied (date format, task tag) and the resolved folder. */
export interface ToolContext {
  settings: TaskSettings;
  root: TaskRoot;
}

export async function toolContext(): Promise<ToolContext> {
  // getTaskSettings sets the date format and task tag used by every write, so it must run first.
  const settings = getTaskSettings();
  return { settings, root: await getTaskRoot(settings) };
}

/* ---------- ids ---------- */

function hashBlock(task: Pick<MarkdownTask, "raw" | "children">): string {
  return createHash("sha1")
    .update([task.raw, ...task.children].join("\n"))
    .digest("hex")
    .slice(0, 10);
}

/**
 * Task ids the AI can pass back: note path plus a hash of the task line and its notes.
 * They survive tasks being added above, and change when the task itself is edited.
 * Tasks that are identical down to their notes get a `~2`, `~3` suffix in file order.
 */
export function assignIds(tasks: MarkdownTask[]): Map<MarkdownTask, string> {
  const seen = new Map<string, number>();
  const ids = new Map<MarkdownTask, string>();
  for (const t of [...tasks].sort((a, b) => a.relativePath.localeCompare(b.relativePath) || a.line - b.line)) {
    const base = `${t.relativePath}::${hashBlock(t)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    ids.set(t, n === 1 ? base : `${base}~${n}`);
  }
  return ids;
}

/** The id of one task, given every task in its note (needed to number duplicates). */
export function taskId(task: MarkdownTask, noteTasks: MarkdownTask[]): string {
  return assignIds(noteTasks).get(task) ?? `${task.relativePath}::${hashBlock(task)}`;
}

function parseId(id: string): { relativePath: string; hash: string; nth?: number } {
  const at = id.lastIndexOf("::");
  if (at <= 0) throw new Error(`Invalid task id "${id}". Get ids from get-tasks.`);
  const [hash, nth] = id.slice(at + 2).split("~");
  return { relativePath: id.slice(0, at), hash, nth: nth ? Number(nth) : undefined };
}

async function readNoteTasks(ctx: ToolContext, relativePath: string): Promise<MarkdownTask[]> {
  const file = await resolveNote(ctx.root.path, relativePath);
  const content = await fs.readFile(file, "utf8");
  const { query } = ctx.settings;
  const frontmatter = content.startsWith("---") ? parsedYAMLFrontmatter(content) : undefined;
  return parseTasks(
    content,
    relativePath,
    isOpenProject(frontmatter, query),
    placeOf(frontmatter, relativePath, query)
  );
}

/** Finds a task by id, re-reading its note so edits always act on what's on disk now. */
export async function findTaskById(ctx: ToolContext, id: string): Promise<MarkdownTask> {
  const { relativePath, hash } = parseId(id.trim());
  const tasks = await readNoteTasks(ctx, relativePath).catch(() => {
    throw new Error(`Note not found for task id "${id}".`);
  });
  const { nth } = parseId(id.trim());
  const matches = tasks.filter((t) => hashBlock(t) === hash);
  // A bare id must match exactly one task; a numbered one must still have that many copies.
  const task = nth
    ? matches.length >= nth
      ? matches[nth - 1]
      : undefined
    : matches.length === 1
    ? matches[0]
    : undefined;
  if (!task) {
    throw new Error(
      matches.length > 1
        ? `Task id "${id}" matches ${matches.length} identical tasks; call get-tasks for fresh ids.`
        : `Task "${id}" not found. It may have been edited; call get-tasks for fresh ids.`
    );
  }
  return task;
}

/* ---------- output ---------- */

export interface ToolTask {
  id: string;
  title: string;
  status: TaskStatus;
  /** Project or note title; "Inbox" for the inbox note */
  project: string;
  /** Area the note belongs to, e.g. "Work" */
  area?: string;
  /** Note path relative to the tasks folder */
  path: string;
  /** Things' When: the day the user plans to do it */
  when?: string;
  due?: string;
  priority?: Priority;
  waiting: boolean;
  /** Tagged #doing: the one task the user is working on now */
  doing: boolean;
  overdue: boolean;
  completedOn?: string;
  cancelledOn?: string;
  notes?: string;
  /** Opens the task's note in the user's app; use it for markdown links */
  openUrl: string;
}

export function toToolTask(task: MarkdownTask, id: string, ctx: ToolContext, now = today()): ToolTask {
  const isInbox = path.normalize(task.relativePath) === path.normalize(ctx.settings.inboxNotePath);
  const notes = childNotes(task).join("\n");
  const file = path.join(ctx.root.path, task.relativePath);
  const target = openTarget(ctx.settings.openWith, file, task.line + 1);
  return {
    id,
    title: withoutStatusTags(task.title),
    status: task.status,
    project: isInbox ? "Inbox" : task.note,
    area: task.area,
    path: task.relativePath,
    when: whenOf(task),
    due: task.due,
    priority: task.priority,
    waiting: task.waiting,
    doing: task.status === "open" && task.doing,
    overdue: task.status === "open" && groupOf(task, now) === "overdue",
    completedOn: task.done,
    cancelledOn: task.cancelled,
    notes: notes || undefined,
    openUrl: target.includes("://") ? target : pathToFileURL(target).href,
  };
}

/* ---------- query ---------- */

export type ToolList =
  | "today"
  | "overdue"
  | "upcoming"
  | "anytime"
  | "inbox"
  | "waiting"
  | "doing"
  | "open"
  | "completed"
  | "all";

export interface TaskQuery {
  list?: ToolList;
  search?: string;
  project?: string;
  /** Every project and loose task in this area */
  area?: string;
  from?: string;
  to?: string;
  /** Only tasks at this priority or higher */
  priority?: string;
  limit?: number;
}

export const DEFAULT_LIMIT = 200;

function matchesProject(task: MarkdownTask, name: string, projects: Project[], inbox: string): boolean {
  const n = name.trim().toLowerCase();
  if (n === "inbox") return path.normalize(task.relativePath) === path.normalize(inbox);
  const project = findProject(name, projects);
  if (project) return path.normalize(project.relativePath) === path.normalize(task.relativePath);
  return task.note.toLowerCase() === n || task.relativePath.toLowerCase() === n;
}

function inRange(date: string | undefined, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  if (!date) return false;
  return (!from || date >= from) && (!to || date <= to);
}

/** Filters and sorts tasks for get-tasks. Pure, so it is tested without the file system. */
export function filterTasks(
  tasks: MarkdownTask[],
  q: TaskQuery,
  projects: Project[],
  inbox: string,
  now = today()
): { tasks: MarkdownTask[]; total: number } {
  const list = q.list ?? "open";
  const terms = (q.search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const closedDate = (t: MarkdownTask) => t.done ?? t.cancelled;

  const matched = tasks.filter((t) => {
    if (list === "completed") {
      if (t.status === "open" || !inRange(closedDate(t), q.from, q.to)) return false;
    } else {
      if (list !== "all" && t.status !== "open") return false;
      if (list === "overdue" && groupOf(t, now) !== "overdue") return false;
      if (list === "doing" && !t.doing) return false;
      if (["today", "upcoming", "anytime", "inbox", "waiting"].includes(list)) {
        if (!inList(t, list as "today", inbox, now)) return false;
      }
      // A range matches when either date (When or due) falls inside it.
      if ((q.from || q.to) && !inRange(whenOf(t), q.from, q.to) && !inRange(t.due, q.from, q.to)) return false;
    }
    if (q.area?.trim() && !inArea(t, areaKey(q.area))) return false;
    if (q.project && !matchesProject(t, q.project, projects, inbox)) return false;
    if (isPriority(q.priority) && (!t.priority || priorityRank(t.priority) > priorityRank(q.priority))) return false;
    if (terms.length) {
      const hay = [t.title, t.note, ...t.children].join(" ").toLowerCase();
      if (!terms.every((term) => hay.includes(term))) return false;
    }
    return true;
  });

  const overdueFirst = (t: MarkdownTask) => (t.status === "open" && groupOf(t, now) === "overdue" ? 0 : 1);
  matched.sort((a, b) =>
    list === "completed"
      ? (closedDate(b) ?? "").localeCompare(closedDate(a) ?? "")
      : overdueFirst(a) - overdueFirst(b) || compareTasks(a, b)
  );
  const limit = q.limit && q.limit > 0 ? Math.floor(q.limit) : DEFAULT_LIMIT;
  return { tasks: matched.slice(0, limit), total: matched.length };
}

export async function queryTasks(ctx: ToolContext, q: TaskQuery) {
  for (const [label, value] of [
    ["from", q.from],
    ["to", q.to],
  ] as const) {
    if (value !== undefined && value !== "" && !isIsoDate(value)) throw new Error(`${label} must be yyyy-mm-dd.`);
  }
  const [loaded, { projects, areas }] = await Promise.all([
    loadTasks(ctx.root, ctx.settings),
    loadPlaces(ctx.root, ctx.settings),
  ]);
  const tasks = withAreaNames(loaded, areas);
  if (q.area?.trim() && !findArea(q.area, areas)) {
    throw new Error(`No area "${q.area.trim()}". Areas: ${areas.map((a) => a.name).join(", ") || "none"}.`);
  }
  const now = today();
  const ids = assignIds(tasks);
  const result = filterTasks(
    tasks,
    { ...q, from: q.from || undefined, to: q.to || undefined },
    projects,
    ctx.settings.inboxNotePath,
    now
  );
  return {
    today: now,
    total: result.total,
    returned: result.tasks.length,
    tasks: result.tasks.map((t) => toToolTask(t, ids.get(t) ?? "", ctx, now)),
  };
}

export async function listProjects(ctx: ToolContext) {
  const [{ projects, areas }, tasks] = await Promise.all([
    loadPlaces(ctx.root, ctx.settings),
    loadTasks(ctx.root, ctx.settings),
  ]);
  const open = tasks.filter((t) => t.status === "open");
  return {
    today: today(),
    inbox: ctx.settings.inboxNotePath,
    areas: areas.map((a) => ({ name: a.name, openTasks: open.filter((t) => inArea(t, a.key)).length })),
    projects: buildProjectContext(projects, open, ctx.settings.position).map((p) => ({
      title: p.title,
      path: p.relativePath,
      aliases: p.aliases.length ? p.aliases : undefined,
      description: p.description,
      area: p.area,
      openTasks: open.filter((t) => path.normalize(t.relativePath) === path.normalize(p.relativePath)).length,
      recentTasks: p.recentTasks.length ? p.recentTasks.map(withoutStatusTags) : undefined,
    })),
  };
}

/* ---------- create ---------- */

const CLEAR = new Set(["none", "clear", "null", "remove"]);

export interface NewTaskInput {
  title: string;
  notes?: string;
  project?: string;
  area?: string;
  when?: string;
  due?: string;
  priority?: string;
  waiting?: boolean;
}

export function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value).isValid;
}

function checkDate(value: string | undefined, label: string, warnings: string[]): string | undefined {
  const v = value?.trim();
  if (!v) return undefined;
  if (isIsoDate(v)) return v;
  warnings.push(`Ignored ${label} "${v}" (use yyyy-mm-dd)`);
  return undefined;
}

/** True when the AI asked for the Inbox rather than a project. */
function isInboxName(name: string, inbox: string): boolean {
  const n = name.trim().toLowerCase();
  return n === "inbox" || path.normalize(n) === path.normalize(inbox.toLowerCase());
}

function findArea(name: string, areas: Area[]): Area | undefined {
  return areas.find((a) => a.key === areaKey(name) || a.relativePath === name.trim());
}

interface Destination {
  project?: Project;
  area?: Area;
  /** Why the request couldn't be followed; project and area are unset unless the area still applies */
  missing?: string;
  /** Set when the place found may not be the one meant */
  warning?: string;
}

/**
 * Where a tool call asks tasks to go; an empty result means the Inbox. `area` always means an area's own
 * note. `project` may also name an area, but when a project has the same name it wins, with a warning.
 */
export function findDestination(
  to: { project?: string; area?: string },
  projects: Project[],
  areas: Area[],
  inbox: string
): Destination {
  const projectName = to.project?.trim();
  const areaName = to.area?.trim();
  const area = areaName ? findArea(areaName, areas) : undefined;
  if (projectName && !isInboxName(projectName, inbox)) {
    const project = findProject(projectName, projects);
    if (project) {
      if (areaName && !inArea(project, area?.key ?? areaKey(areaName)))
        return { project, warning: `Project "${project.title}" is not in area "${areaName}"` };
      const byName = path.normalize(projectName).toLowerCase() !== path.normalize(project.relativePath).toLowerCase();
      if (!areaName && byName && findArea(projectName, areas))
        return { project, warning: `"${projectName}" is also an area; this is the project` };
      return { project };
    }
    const named = areaName ? undefined : findArea(projectName, areas);
    return named ? { area: named } : { area, missing: `No project "${projectName}"` };
  }
  return areaName && !area ? { missing: `No area "${areaName}"` } : { area };
}

function areaLabel(area: Area): string {
  return `${area.name} (area)`;
}

/** Where an update would move the task, for its confirmation; undefined when it isn't moving. */
export async function describeMove(ctx: ToolContext, u: Pick<TaskUpdate, "project" | "area">) {
  if (!u.project?.trim() && !u.area?.trim()) return undefined;
  const { projects, areas } = await loadPlaces(ctx.root, ctx.settings);
  const { project, area, missing, warning } = findDestination(u, projects, areas, ctx.settings.inboxNotePath);
  if (missing) return missing;
  return [project?.title ?? (area ? areaLabel(area) : "Inbox"), warning].filter(Boolean).join(" · ");
}

/**
 * Turns tool input into drafts. Never trusts it: unknown projects go to the Inbox with a warning,
 * bad dates are dropped, and only paths of real projects are ever written to.
 */
export function toDrafts(
  inputs: NewTaskInput[],
  projects: Project[],
  inbox: string,
  followUp?: string,
  areas: Area[] = []
): DraftTask[] {
  const drafts = inputs
    .filter((i) => i && typeof i.title === "string" && i.title.trim())
    .map((i): DraftTask => {
      const warnings: string[] = [];
      let title = i.title.trim().replace(/\s*\r?\n\s*/g, " ");
      if (i.waiting && !hasWaitingTag(title)) title = `${title} ${WAITING_TAG}`;
      const draft: DraftTask = {
        id: newDraftId(),
        title,
        notes: i.notes?.trim() || undefined,
        when: checkDate(i.when, "when", warnings),
        due: checkDate(i.due, "due", warnings),
        warnings,
      };
      const priority = i.priority?.trim().toLowerCase();
      if (isPriority(priority)) draft.priority = priority;
      else if (priority && !CLEAR.has(priority)) warnings.push(`Ignored priority "${i.priority?.trim()}"`);
      const { project, area, missing, warning } = findDestination(i, projects, areas, inbox);
      if (project) {
        draft.projectPath = project.relativePath;
        draft.projectTitle = project.title;
      } else if (area) {
        draft.projectPath = area.relativePath;
        draft.projectTitle = area.name;
        draft.area = area;
      }
      if (missing) warnings.push(`${missing}; added to ${area?.name ?? "Inbox"}`);
      if (warning) warnings.push(warning);
      return draft;
    });
  return applyWaitingDefault(drafts, followUp);
}

export function defaultFollowUp(settings: TaskSettings): string | undefined {
  return settings.waitingFollowUpDays ? toISO(followUpDate(settings.waitingFollowUpDays)) : undefined;
}

export async function prepareDrafts(ctx: ToolContext, inputs: NewTaskInput[]): Promise<DraftTask[]> {
  const { projects, areas } = await loadPlaces(ctx.root, ctx.settings);
  return toDrafts(inputs ?? [], projects, ctx.settings.inboxNotePath, defaultFollowUp(ctx.settings), areas);
}

export function describeDraft(d: DraftTask): string {
  return [
    d.area ? areaLabel(d.area) : d.projectTitle ?? "Inbox",
    d.when && `when ${d.when}`,
    d.due && `due ${d.due}`,
    d.priority && `${d.priority} priority`,
    d.notes && "with notes",
    ...d.warnings,
  ]
    .filter(Boolean)
    .join(" · ");
}

export async function createTasks(ctx: ToolContext, inputs: NewTaskInput[]) {
  const drafts = await prepareDrafts(ctx, inputs);
  if (drafts.length === 0) throw new Error("No tasks to create: every task needs a title.");
  const s = ctx.settings;
  for (const { area } of drafts) if (area) await ensureArea(ctx.root.path, area, s.query, s.heading);
  const result = await saveDrafts(drafts, {
    rootPath: ctx.root.path,
    inboxNotePath: s.inboxNotePath,
    heading: s.heading,
    position: s.position,
    creationDate: s.creationDate,
  });

  // Read back each task from the exact line it was written to, so the AI gets the right id straight away.
  const saved = drafts.filter((d) => result.savedIds.includes(d.id));
  const notes = [...new Set(saved.map((d) => d.projectPath ?? s.inboxNotePath))];
  const byNote = new Map<string, MarkdownTask[]>();
  await Promise.all(notes.map(async (n) => byNote.set(n, await readNoteTasks(ctx, n).catch(() => []))));
  const now = today();
  const created = saved.map((d) => {
    const where = result.lines[d.id];
    const noteTasks = (where && byNote.get(where.note)) || [];
    // Another app could have edited the note meanwhile: only trust the line if it still holds this task.
    const task = noteTasks.find(
      (t) => t.line === where?.line && (t.title === d.title || t.title === withTaskTag(d.title))
    );
    const warnings = d.warnings.length ? d.warnings : undefined;
    return task
      ? { ...toToolTask(task, taskId(task, noteTasks), ctx, now), warnings }
      : { title: d.title, project: d.projectTitle ?? "Inbox", warnings };
  });
  return {
    created,
    failed: result.error ? { title: result.error.draft.title, error: result.error.message } : undefined,
    notSaved: result.error ? drafts.filter((d) => !result.savedIds.includes(d.id)).map((d) => d.title) : undefined,
  };
}

/* ---------- update ---------- */

export const TASK_CHANGED = "Task changed on disk since it was read; call get-tasks for fresh ids.";

/**
 * Guard for writes: the block found under the note's lock must be the one the tool read.
 * Otherwise notes added meanwhile would be overwritten, or a duplicate line edited instead.
 */
export function unchanged(fresh: string[], expected: string[]): true {
  if (fresh.length !== expected.length || fresh.some((l, i) => l !== expected[i])) throw new Error(TASK_CHANGED);
  return true;
}

export interface TaskUpdate {
  id: string;
  title?: string;
  /** Replaces all notes and subtasks. Always literal text: only clearNotes deletes them. */
  notes?: string;
  clearNotes?: boolean;
  addNotes?: string;
  when?: string;
  due?: string;
  waiting?: boolean;
  doing?: boolean;
  status?: TaskStatus;
  project?: string;
  area?: string;
  priority?: string;
}

/** undefined: leave as is; null: clear; otherwise the new priority. */
export function priorityChange(value: string | undefined): Priority | null | undefined {
  const v = value?.trim().toLowerCase();
  if (!v) return undefined;
  if (CLEAR.has(v)) return null;
  if (!isPriority(v)) throw new Error(`priority must be one of ${PRIORITIES.join(", ")}, or "none" to clear it.`);
  return v;
}

/** undefined: leave as is; null: clear; string: set. */
export function dateChange(value: string | undefined, label: string): string | null | undefined {
  // Models often send "" for fields they don't mean to change, so only an explicit "none" clears.
  const v = value?.trim();
  if (!v) return undefined;
  if (CLEAR.has(v.toLowerCase())) return null;
  if (!isIsoDate(v)) throw new Error(`${label} must be yyyy-mm-dd, or "none" to clear it.`);
  return v;
}

const toDate = (iso: string | null) => (iso ? DateTime.fromISO(iso).toJSDate() : null);

/** Applies field changes to a task's block (task line plus child lines). Pure, for tests. */
export function editBlock(block: string[], u: Partial<TaskUpdate>, followUp?: string, now = today()): string[] {
  let line = block[0];
  const [current] = parseTasks(line, "x.md", false);
  const when = dateChange(u.when, "when");
  const due = dateChange(u.due, "due");
  const priority = priorityChange(u.priority);

  if (u.clearNotes && u.notes?.trim()) throw new Error("Send notes or clearNotes, not both.");
  if (u.waiting && u.doing) throw new Error("A task can't be waiting and doing at once.");
  const title = u.title?.trim();
  if (title) {
    // A new title keeps the #waiting and #doing tags unless the update changes them.
    const keepWaiting = (u.waiting ?? current?.waiting) && !hasWaitingTag(title);
    const keepDoing = (u.doing ?? current?.doing) && !hasDoingTag(title);
    const tags = [keepWaiting && WAITING_TAG, keepDoing && DOING_TAG].filter(Boolean);
    line = lineEdits.setTitle(line, [title, ...tags].join(" "));
  }
  if (u.waiting !== undefined && u.waiting !== current?.waiting) {
    // Turning waiting on uses the given When date, else the default follow-up; off clears the follow-up.
    line = u.waiting
      ? lineEdits.setWaiting(
          line,
          true,
          when !== undefined ? toDate(when) : followUp && !whenOf(current ?? {}) ? toDate(followUp) : undefined
        )
      : lineEdits.setWaiting(line, false);
  }
  if (u.doing !== undefined && u.doing !== current?.doing) line = lineEdits.setDoing(line, u.doing);
  if (when !== undefined) line = lineEdits.setWhen(line, toDate(when));
  if (due !== undefined) line = lineEdits.setDate(line, "due", toDate(due));
  if (priority !== undefined) line = lineEdits.setPriority(line, priority);
  if (u.status && u.status !== current?.status) {
    line =
      u.status === "completed"
        ? lineEdits.complete(line, now)
        : u.status === "cancelled"
        ? lineEdits.cancel(line, now)
        : lineEdits.reopen(line);
  }
  let children = u.clearNotes ? [] : u.notes?.trim() ? notesToChildren(u.notes, line) : block.slice(1);
  if (u.addNotes?.trim()) children = [...children, ...notesToChildren(u.addNotes, line)];
  return [line, ...children];
}

export async function updateTask(ctx: ToolContext, u: TaskUpdate) {
  return applyTaskUpdate(ctx, await findTaskById(ctx, u.id), u);
}

/**
 * The task just written: the one at its line, or the only one with its exact block if the note changed since.
 * Never goes by the task's text alone, since another task can share it.
 */
function findPlaced(tasks: MarkdownTask[], { line, block }: PlacedBlock): MarkdownTask | undefined {
  const same = tasks.filter((t) => {
    const lines = [t.raw, ...t.children];
    return lines.length === block.length && lines.every((l, i) => l === block[i]);
  });
  return same.find((t) => t.line === line) ?? (same.length === 1 ? same[0] : undefined);
}

/** Updates a task already in hand. Refuses if its line or notes changed on disk since it was read. */
export async function applyTaskUpdate(ctx: ToolContext, task: MarkdownTask, u: Partial<TaskUpdate>) {
  const s = ctx.settings;

  const warnings: string[] = [];
  let target: string | undefined;
  if (u.project?.trim() || u.area?.trim()) {
    const { projects, areas } = await loadPlaces(ctx.root, s);
    const { project, area, missing, warning } = findDestination(u, projects, areas, s.inboxNotePath);
    if (missing) throw new Error(`${missing}. Call get-projects for the list.`);
    if (warning) warnings.push(warning);
    if (area) await ensureArea(ctx.root.path, area, s.query, s.heading);
    target = (project ?? area)?.relativePath ?? s.inboxNotePath;
    if (path.normalize(target) === path.normalize(task.relativePath)) target = undefined;
  }

  const block = [task.raw, ...task.children];
  const edited = editBlock(block, u, defaultFollowUp(s));
  const changed = edited.length !== block.length || edited.some((l, i) => l !== block[i]);
  // A move alone is checked too: if the note shifted, another task with the same text could be moved instead.
  if (changed || target) await editTaskBlock(ctx.root.path, task, (fresh) => unchanged(fresh, block) && edited);

  let finalPath = task.relativePath;
  let placed: PlacedBlock = { line: task.line, block: edited };
  if (target) {
    const moved = { ...task, raw: edited[0], children: edited.slice(1) };
    placed = await moveTask(ctx.root.path, moved, target, s.heading, s.position);
    finalPath = target;
  }

  const [result] = parseTasks(edited[0], finalPath, false);
  if (u.doing && result?.status === "open" && result.doing) {
    // One doing task at a time: starting this one stops any other.
    const here = path.normalize(finalPath);
    const all = await loadTasks(ctx.root, s);
    const started = findPlaced(
      all.filter((t) => path.normalize(t.relativePath) === here),
      placed
    );
    // If it can't be told apart, leave every task with its text alone rather than stop the one just started.
    const isStarted = (t: MarkdownTask) =>
      started ? t === started : path.normalize(t.relativePath) === here && t.raw === placed.block[0];
    const others = doingTasks(all).filter((t) => !isStarted(t));
    for (const t of others) await editTaskLine(ctx.root.path, t, (l) => lineEdits.setDoing(l, false));
  }

  if (task.status === "open" && result && result.status !== "open") {
    try {
      await completeFocusFor(task);
    } catch {
      warnings.push(FOCUS_STILL_RUNNING);
    }
  }

  // Find the task again for a fresh id.
  const tasks = await readNoteTasks(ctx, finalPath);
  const after = findPlaced(tasks, placed);
  return {
    ...(after ? toToolTask(after, taskId(after, tasks), ctx) : { updated: true, path: finalPath }),
    warnings: warnings.length ? warnings : undefined,
  };
}

export async function removeTask(ctx: ToolContext, id: string) {
  const task = await findTaskById(ctx, id);
  const block = [task.raw, ...task.children];
  await editTaskBlock(ctx.root.path, task, (fresh) => unchanged(fresh, block) && []);
  return { deleted: withoutStatusTags(task.title), project: task.note };
}

export async function addProject(ctx: ToolContext, name: string, description?: string, areaName?: string) {
  const s = ctx.settings;
  // Reuse the spelling of an existing area.
  const area = areaName?.trim()
    ? areaFor(areaName, (await loadPlaces(ctx.root, s)).areas, s.areasFolder).name
    : undefined;
  const project = await createProject(ctx.root.path, name, s.query, s.heading, s.projectsFolder, area);
  if (description?.trim()) {
    const file = await resolveNote(ctx.root.path, project.relativePath);
    const content = await fs.readFile(file, "utf8");
    const line = `description: ${JSON.stringify(description.trim())}`;
    await fs.writeFile(file, content.replace(/^---\n/, `---\n${line}\n`));
  }
  return { title: project.title, path: project.relativePath, area };
}
export { withoutStatusTags };
