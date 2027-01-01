import { DateTime } from "luxon";
import { captureTask, ensureNote, Project, TaskPosition } from "./captureTask.service";
import { hasWaitingTag, MarkdownTask } from "./tasks.service";
import type { Priority } from "./priority";
import type { Area } from "./areas";

/** A validated task waiting to be written. Dates are yyyy-mm-dd. */
export interface DraftTask {
  id: string;
  title: string;
  notes?: string;
  /** Folder-relative path of the project note; undefined means Inbox */
  projectPath?: string;
  projectTitle?: string;
  /** Set when the task goes straight into an area; projectPath is then the area's note, which may not exist yet */
  area?: Area;
  when?: string;
  due?: string;
  priority?: Priority;
  /** What was adjusted from the AI's input, e.g. an unknown project sent to Inbox */
  warnings: string[];
}

/** A project plus its recent task titles, shown to the AI for routing and title style. */
export interface ProjectContext extends Project {
  recentTasks: string[];
}

const DETAILED_PROJECTS = 15;
const RECENT_TASKS = 5;

/**
 * Adds recent task titles to the most recently edited projects so the AI can route by topic and copy title style.
 * "Recent" is file order: newest first when tasks are prepended, last when appended.
 */
export function buildProjectContext(
  projects: Project[],
  tasks: MarkdownTask[],
  position: TaskPosition,
  detailed = DETAILED_PROJECTS,
  perProject = RECENT_TASKS
): ProjectContext[] {
  const byNote = new Map<string, MarkdownTask[]>();
  for (const t of tasks) {
    if (t.indent > 0) continue;
    const list = byNote.get(t.relativePath) ?? [];
    list.push(t);
    byNote.set(t.relativePath, list);
  }
  return projects.map((p, i) => {
    if (i >= detailed) return { ...p, recentTasks: [] };
    const list = (byNote.get(p.relativePath) ?? []).slice().sort((a, b) => a.line - b.line);
    const ordered = position === "append" ? list.reverse() : list;
    return { ...p, recentTasks: ordered.slice(0, perProject).map((t) => t.title) };
  });
}

let counter = 0;
export function newDraftId(): string {
  counter += 1;
  return `d${Date.now().toString(36)}${counter}`;
}

export function findProject(name: string, projects: Project[]): Project | undefined {
  const n = name
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const byPath = projects.find((p) => p.relativePath.toLowerCase() === n);
  if (byPath) return byPath;
  const only = (matches: Project[]) => (matches.length === 1 ? matches[0] : undefined);
  return (
    only(projects.filter((p) => p.title.toLowerCase() === n)) ??
    only(projects.filter((p) => p.aliases.some((a) => a.toLowerCase() === n)))
  );
}

/**
 * Gives waiting drafts without a when date the default follow-up.
 * Skips drafts that were already waiting before a revision, so a follow-up the user removed stays removed.
 */
export function applyWaitingDefault(
  drafts: DraftTask[],
  followUp: string | undefined,
  previous: DraftTask[] = []
): DraftTask[] {
  if (!followUp) return drafts;
  const wasWaiting = new Set(previous.filter((d) => hasWaitingTag(d.title)).map((d) => d.id));
  return drafts.map((d) => (hasWaitingTag(d.title) && !d.when && !wasWaiting.has(d.id) ? { ...d, when: followUp } : d));
}

/**
 * Order to write drafts in so they read top-to-bottom in dictated order:
 * with prepend each new task lands above the previous one, so write in reverse.
 */
export function saveOrder<T>(drafts: T[], position: TaskPosition): T[] {
  return position === "prepend" ? drafts.slice().reverse() : drafts.slice();
}

export function isoToDate(iso?: string): Date | undefined {
  return iso ? DateTime.fromISO(iso).startOf("day").toJSDate() : undefined;
}

export interface SaveTarget {
  rootPath: string;
  inboxNotePath: string;
  heading: string;
  position: TaskPosition;
  creationDate: boolean;
}

export interface SaveResult {
  savedIds: string[];
  /** Where each saved draft's task line is now, by draft id (0-based line in its note) */
  lines: Record<string, { note: string; line: number }>;
  error?: { draft: DraftTask; message: string };
}

/**
 * Writes drafts one at a time. Never in parallel: captureTask reads and rewrites the whole note,
 * so concurrent writes to the same note would drop tasks. Stops at the first failure.
 */
export async function saveDrafts(drafts: DraftTask[], target: SaveTarget): Promise<SaveResult> {
  const savedIds: string[] = [];
  const lines: SaveResult["lines"] = {};
  if (drafts.some((d) => !d.projectPath)) {
    try {
      await ensureNote(target.rootPath, target.inboxNotePath);
    } catch (error) {
      const draft = drafts.find((d) => !d.projectPath) as DraftTask;
      return { savedIds, lines, error: { draft, message: error instanceof Error ? error.message : String(error) } };
    }
  }
  for (const draft of saveOrder(drafts, target.position)) {
    const note = draft.projectPath ?? target.inboxNotePath;
    try {
      const where = await captureTask(
        target.rootPath,
        note,
        {
          title: draft.title,
          notes: draft.notes,
          when: isoToDate(draft.when),
          due: isoToDate(draft.due),
          created: target.creationDate ? new Date() : null,
          priority: draft.priority,
        },
        target.heading,
        target.position
      );
      // Lines added above tasks written earlier to the same note push them down.
      for (const prev of Object.values(lines)) {
        if (prev.note === note && prev.line >= where.start) prev.line += where.added;
      }
      lines[draft.id] = { note, line: where.line };
      savedIds.push(draft.id);
    } catch (error) {
      return { savedIds, lines, error: { draft, message: error instanceof Error ? error.message : String(error) } };
    }
  }
  return { savedIds, lines };
}
