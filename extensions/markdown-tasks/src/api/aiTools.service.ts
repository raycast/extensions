import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { DateTime } from "luxon";
import { createProject, Project, resolveNote } from "./captureTask.service";
import { openTarget } from "./opener";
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
import { getTaskRoot, getTaskSettings, loadProjects, loadTasks, TaskSettings } from "./taskSettings";
import {
  childNotes,
  deleteTask,
  editTaskBlock,
  followUpDate,
  groupOf,
  hasWaitingTag,
  inList,
  lineEdits,
  MarkdownTask,
  moveTask,
  notesToChildren,
  parseTasks,
  sortKey,
  TaskStatus,
  toISO,
  today,
  whenOf,
  withoutWaitingTag,
  WAITING_TAG,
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

function hashLine(raw: string): string {
  return createHash("sha1").update(raw).digest("hex").slice(0, 10);
}

/**
 * A task id the AI can pass back: note path plus a hash of the exact line.
 * Survives other tasks being added above it; changes when the task line itself is edited.
 */
export function taskId(task: Pick<MarkdownTask, "relativePath" | "raw">): string {
  return `${task.relativePath}::${hashLine(task.raw)}`;
}

function parseId(id: string): { relativePath: string; hash: string } {
  const at = id.lastIndexOf("::");
  if (at <= 0) throw new Error(`Invalid task id "${id}". Get ids from get-tasks.`);
  return { relativePath: id.slice(0, at), hash: id.slice(at + 2) };
}

async function readNoteTasks(ctx: ToolContext, relativePath: string): Promise<MarkdownTask[]> {
  const file = await resolveNote(ctx.root.path, relativePath);
  const content = await fs.readFile(file, "utf8");
  const projects = await loadProjects(ctx.root, ctx.settings);
  const inProject = projects.some((p) => path.normalize(p.relativePath) === path.normalize(relativePath));
  return parseTasks(content, relativePath, inProject);
}

/** Finds a task by id, re-reading its note so edits always act on what's on disk now. */
export async function findTaskById(ctx: ToolContext, id: string): Promise<MarkdownTask> {
  const { relativePath, hash } = parseId(id.trim());
  const tasks = await readNoteTasks(ctx, relativePath).catch(() => {
    throw new Error(`Note not found for task id "${id}".`);
  });
  const task = tasks.find((t) => hashLine(t.raw) === hash);
  if (!task) throw new Error(`Task "${id}" not found. It may have been edited; call get-tasks for fresh ids.`);
  return task;
}

/* ---------- output ---------- */

export interface ToolTask {
  id: string;
  title: string;
  status: TaskStatus;
  /** Project or note title; "Inbox" for the inbox note */
  project: string;
  /** Note path relative to the tasks folder */
  path: string;
  /** Things' When: the day the user plans to do it */
  when?: string;
  due?: string;
  waiting: boolean;
  overdue: boolean;
  completedOn?: string;
  cancelledOn?: string;
  notes?: string;
  /** Opens the task's note in the user's app; use it for markdown links */
  openUrl: string;
}

export function toToolTask(task: MarkdownTask, ctx: ToolContext, now = today()): ToolTask {
  const isInbox = path.normalize(task.relativePath) === path.normalize(ctx.settings.inboxNotePath);
  const notes = childNotes(task).join("\n");
  const file = path.join(ctx.root.path, task.relativePath);
  const target = openTarget(ctx.settings.openWith, file, task.line + 1);
  return {
    id: taskId(task),
    title: withoutWaitingTag(task.title),
    status: task.status,
    project: isInbox ? "Inbox" : task.note,
    path: task.relativePath,
    when: whenOf(task),
    due: task.due,
    waiting: task.waiting,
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
  | "open"
  | "completed"
  | "all";

export interface TaskQuery {
  list?: ToolList;
  search?: string;
  project?: string;
  from?: string;
  to?: string;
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
      if (["today", "upcoming", "anytime", "inbox", "waiting"].includes(list)) {
        if (!inList(t, list as "today", inbox, now)) return false;
      }
      // A range matches when either date (When or due) falls inside it.
      if ((q.from || q.to) && !inRange(whenOf(t), q.from, q.to) && !inRange(t.due, q.from, q.to)) return false;
    }
    if (q.project && !matchesProject(t, q.project, projects, inbox)) return false;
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
      : overdueFirst(a) - overdueFirst(b) || sortKey(a).localeCompare(sortKey(b))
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
  const [tasks, projects] = await Promise.all([
    loadTasks(ctx.root, ctx.settings),
    loadProjects(ctx.root, ctx.settings),
  ]);
  const now = today();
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
    tasks: result.tasks.map((t) => toToolTask(t, ctx, now)),
  };
}

export async function listProjects(ctx: ToolContext) {
  const [projects, tasks] = await Promise.all([
    loadProjects(ctx.root, ctx.settings),
    loadTasks(ctx.root, ctx.settings),
  ]);
  const open = tasks.filter((t) => t.status === "open");
  return {
    today: today(),
    inbox: ctx.settings.inboxNotePath,
    projects: buildProjectContext(projects, open, ctx.settings.position).map((p) => ({
      title: p.title,
      path: p.relativePath,
      aliases: p.aliases.length ? p.aliases : undefined,
      description: p.description,
      openTasks: open.filter((t) => path.normalize(t.relativePath) === path.normalize(p.relativePath)).length,
      recentTasks: p.recentTasks.length ? p.recentTasks.map(withoutWaitingTag) : undefined,
    })),
  };
}

/* ---------- create ---------- */

export interface NewTaskInput {
  title: string;
  notes?: string;
  project?: string;
  when?: string;
  due?: string;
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

/**
 * Turns tool input into drafts. Never trusts it: unknown projects go to the Inbox with a warning,
 * bad dates are dropped, and only paths of real projects are ever written to.
 */
export function toDrafts(inputs: NewTaskInput[], projects: Project[], inbox: string, followUp?: string): DraftTask[] {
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
      if (i.project?.trim() && !isInboxName(i.project, inbox)) {
        const project = findProject(i.project, projects);
        if (project) {
          draft.projectPath = project.relativePath;
          draft.projectTitle = project.title;
        } else {
          warnings.push(`No project "${i.project.trim()}"; added to Inbox`);
        }
      }
      return draft;
    });
  return applyWaitingDefault(drafts, followUp);
}

export function defaultFollowUp(settings: TaskSettings): string | undefined {
  return settings.waitingFollowUpDays ? toISO(followUpDate(settings.waitingFollowUpDays)) : undefined;
}

export async function prepareDrafts(ctx: ToolContext, inputs: NewTaskInput[]): Promise<DraftTask[]> {
  const projects = await loadProjects(ctx.root, ctx.settings);
  return toDrafts(inputs ?? [], projects, ctx.settings.inboxNotePath, defaultFollowUp(ctx.settings));
}

export function describeDraft(d: DraftTask): string {
  return [
    d.projectTitle ?? "Inbox",
    d.when && `when ${d.when}`,
    d.due && `due ${d.due}`,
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
  const result = await saveDrafts(drafts, {
    rootPath: ctx.root.path,
    inboxNotePath: s.inboxNotePath,
    heading: s.heading,
    position: s.position,
    creationDate: s.creationDate,
  });

  // Read back the notes written to, so the AI gets ids it can edit straight away.
  const saved = drafts.filter((d) => result.savedIds.includes(d.id));
  const notes = [...new Set(saved.map((d) => d.projectPath ?? s.inboxNotePath))];
  const byNote = new Map<string, MarkdownTask[]>();
  await Promise.all(notes.map(async (n) => byNote.set(n, await readNoteTasks(ctx, n).catch(() => []))));
  const now = today();
  const created = saved.map((d) => {
    const note = d.projectPath ?? s.inboxNotePath;
    const task = byNote
      .get(note)
      ?.find((t) => t.status === "open" && (t.title === d.title || t.title === withTaskTag(d.title)));
    return task
      ? { ...toToolTask(task, ctx, now), warnings: d.warnings.length ? d.warnings : undefined }
      : { title: d.title, project: d.projectTitle ?? "Inbox", warnings: d.warnings.length ? d.warnings : undefined };
  });
  return {
    created,
    failed: result.error ? { title: result.error.draft.title, error: result.error.message } : undefined,
    notSaved: result.error ? drafts.filter((d) => !result.savedIds.includes(d.id)).map((d) => d.title) : undefined,
  };
}

/* ---------- update ---------- */

export interface TaskUpdate {
  id: string;
  title?: string;
  notes?: string;
  addNotes?: string;
  when?: string;
  due?: string;
  waiting?: boolean;
  status?: TaskStatus;
  project?: string;
}

const CLEAR = new Set(["none", "clear", "null", "remove"]);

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
export function editBlock(block: string[], u: TaskUpdate, followUp?: string, now = today()): string[] {
  let line = block[0];
  const [current] = parseTasks(line, "x.md", false);
  const when = dateChange(u.when, "when");
  const due = dateChange(u.due, "due");

  const title = u.title?.trim();
  if (title) {
    const keepWaiting = (u.waiting ?? current?.waiting) && !hasWaitingTag(title);
    line = lineEdits.setTitle(line, keepWaiting ? `${title} ${WAITING_TAG}` : title);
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
  if (when !== undefined) line = lineEdits.setWhen(line, toDate(when));
  if (due !== undefined) line = lineEdits.setDate(line, "due", toDate(due));
  if (u.status && u.status !== current?.status) {
    line =
      u.status === "completed"
        ? lineEdits.complete(line, now)
        : u.status === "cancelled"
        ? lineEdits.cancel(line, now)
        : lineEdits.reopen(line);
  }
  const notes = u.notes?.trim();
  let children = !notes ? block.slice(1) : CLEAR.has(notes.toLowerCase()) ? [] : notesToChildren(u.notes ?? "", line);
  if (u.addNotes?.trim()) children = [...children, ...notesToChildren(u.addNotes, line)];
  return [line, ...children];
}

export async function updateTask(ctx: ToolContext, u: TaskUpdate) {
  const task = await findTaskById(ctx, u.id);
  const s = ctx.settings;

  let target: string | undefined;
  if (u.project !== undefined && u.project.trim()) {
    if (isInboxName(u.project, s.inboxNotePath)) target = s.inboxNotePath;
    else {
      const project = findProject(u.project, await loadProjects(ctx.root, s));
      if (!project) throw new Error(`No project "${u.project}". Call get-projects for the list.`);
      target = project.relativePath;
    }
    if (path.normalize(target) === path.normalize(task.relativePath)) target = undefined;
  }

  const block = [task.raw, ...task.children];
  const edited = editBlock(block, u, defaultFollowUp(s));
  const changed = edited.length !== block.length || edited.some((l, i) => l !== block[i]);
  if (changed) await editTaskBlock(ctx.root.path, task, () => edited);

  let finalPath = task.relativePath;
  if (target) {
    const moved = { ...task, raw: edited[0], children: edited.slice(1) };
    await moveTask(ctx.root.path, moved, target, s.heading, s.position);
    finalPath = target;
  }

  // Find the task again for a fresh id: same line when it stayed, matching line text after a move.
  const tasks = await readNoteTasks(ctx, finalPath);
  const wanted = edited[0].trimStart();
  const after =
    (finalPath === task.relativePath ? tasks.find((t) => t.line === task.line && t.raw === edited[0]) : undefined) ??
    tasks.find((t) => t.raw.trimStart() === wanted);
  return after ? toToolTask(after, ctx) : { updated: true, path: finalPath };
}

export async function removeTask(ctx: ToolContext, id: string) {
  const task = await findTaskById(ctx, id);
  await deleteTask(ctx.root.path, task);
  return { deleted: withoutWaitingTag(task.title), project: task.note };
}

export async function addProject(ctx: ToolContext, name: string, description?: string) {
  const s = ctx.settings;
  const project = await createProject(ctx.root.path, name, s.query, s.heading, s.projectsFolder);
  if (description?.trim()) {
    const file = await resolveNote(ctx.root.path, project.relativePath);
    const content = await fs.readFile(file, "utf8");
    const line = `description: ${JSON.stringify(description.trim())}`;
    await fs.writeFile(file, content.replace(/^---\n/, `---\n${line}\n`));
  }
  return { title: project.title, path: project.relativePath };
}
export { withoutWaitingTag };
