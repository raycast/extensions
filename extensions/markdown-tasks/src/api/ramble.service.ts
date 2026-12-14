import { DateTime } from "luxon";
import { captureTask, ensureNote, Project, TaskPosition } from "./captureTask.service";
import { loadObsidianGlobalFilter } from "./obsidianGlobalFilter";
import { hasWaitingTag, MarkdownTask, taskTitle } from "./tasks.service";

/** A task the AI proposed, held in memory until the user saves it. Dates are yyyy-mm-dd. */
export interface DraftTask {
  id: string;
  title: string;
  notes?: string;
  /** Folder-relative path of the project note; undefined means Inbox */
  projectPath?: string;
  projectTitle?: string;
  /** Low-confidence guess, kept so the user can accept it in one action. The draft itself stays in Inbox. */
  suggestedProjectPath?: string;
  suggestedProjectTitle?: string;
  when?: string;
  due?: string;
  /** What the AI reinterpreted from later corrections, e.g. "date changed to Thu" */
  changes?: string;
  warnings: string[];
}

/** A project plus what the prompt shows about it. */
export interface ProjectContext extends Project {
  recentTasks: string[];
}

export interface ParseResult {
  /** False when the response wasn't usable JSON. An empty `tasks` with ok=true means everything was scratched. */
  ok: boolean;
  tasks: DraftTask[];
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
    return { ...p, recentTasks: ordered.slice(0, perProject).map(taskTitle) };
  });
}

let counter = 0;
export function newDraftId(): string {
  counter += 1;
  return `d${Date.now().toString(36)}${counter}`;
}

function projectLine(p: ProjectContext): string {
  let line = `- ${p.title} [${p.relativePath}]`;
  if (p.aliases.length) line += ` (aliases: ${p.aliases.join(", ")})`;
  if (p.description) line += ` -- ${p.description.replace(/\s+/g, " ").trim()}`;
  if (p.recentTasks.length) line += `\n  recent tasks: ${p.recentTasks.map((t) => JSON.stringify(t)).join("; ")}`;
  return line;
}

function draftForPrompt(d: DraftTask) {
  return {
    id: d.id,
    title: d.title,
    ...(d.notes ? { notes: d.notes } : {}),
    ...(d.projectPath ? { project: d.projectPath } : {}),
    ...(d.when ? { when: d.when } : {}),
    ...(d.due ? { due: d.due } : {}),
  };
}

export interface PromptInput {
  text: string;
  projects: ProjectContext[];
  now?: DateTime;
  /** Revise mode: the drafts as they stand now (including manual edits); `text` is the change instruction. */
  drafts?: DraftTask[];
}

/** Builds the Raycast AI prompt. One call returns the final task list, with the user's own corrections applied. */
export function buildPrompt({ text, projects, now = DateTime.now(), drafts }: PromptInput): string {
  const revise = drafts !== undefined;
  const list = projects.map(projectLine).join("\n");

  const intro = revise
    ? `You manage a list of draft to-dos. Below are the current drafts and an instruction from the user (typed or dictated). Apply the instruction and return the complete updated list. Keep tasks the instruction doesn't touch exactly as they are, with the same id and fields. Remove tasks the user deletes, edit the ones they change (keep their id), and add new ones (no id).`
    : `You turn dictated or typed notes into to-dos. The input is often dictated speech: rambling, filler words, and the speaker changing their mind as they go. Read all of it first, then return the final list of tasks the speaker wants after every correction.`;

  return `${intro}

Return only minified, parsable JSON: {"tasks":[...]}. No code block, no other text. Return {"tasks":[]} if nothing is left.

Today is ${now.toFormat("cccc")}, ${now.toISODate()}.

Task keys (omit any that don't apply):
- id: ${revise ? "the id of the existing task this is. Omit for new tasks." : "omit."}
- title
- notes: extra detail as short lines separated by \\n.
- project: the path in [brackets] of one project from the list below, exactly as written. Omit when none fits (it goes to the Inbox).
- confidence: "high" or "low", how sure you are about the project. Omit with no project.
- when: the day the user plans to do it. yyyy-mm-dd.
- due: a deadline. yyyy-mm-dd.
- changes: a few words on what a later correction changed in this task, e.g. "date changed to Thu", "moved to SES", "renamed". Omit when nothing was corrected.

Splitting:
- One task per distinct action. Cues: "also", "and then", "another one", a new sentence with a new verb.
- Don't split the steps of one job into separate tasks; put the steps in notes.
- Ignore filler and thinking aloud ("um", "okay so", "let me think", "what else").

Corrections (later statements win):
- "actually make that Thursday", "no wait, friday", "push it to next week": change the date of the task being talked about.
- "scratch that", "never mind that one", "forget the PDU thing", "delete the last one": remove that task.
- "put that in SES instead", "that one's for configurator": change its project.
- "call it ...", "rename that to ...": change its title.
- "add a note to the first one ...": add to its notes.
- "it" or "that" means the most recently mentioned task unless the words point to another one. If you can't tell which task a correction is about, apply it to the most recent one and set confidence "low".
- Never keep both the old and the corrected version of a task.

Titles:
- Start with a verb (Fix, Email, Call, Review, Draft, Book, Update, Send). Aim for 3 to 8 words.
- Remove filler, dates, and words said only to pick a project ("for configurator", "in the SES project"). Keep the project word when it is what the task acts on ("Update configurator pricing page").
- Keep names, IDs and jargon as said (PDU, NetSuite, SKUs). Fix obvious dictation misspellings when a project or recent task shows the right spelling.
- Match the wording style of the project's recent tasks.
- Detail beyond the title (context, steps, who, why) goes in notes, not the title.

Waiting for someone else ("waiting on Alex for the contract", "Dan owes me the numbers", "waiting to hear back from legal"):
- Title names what you're waiting for and from whom, not a verb ("Signed contract from Alex"), and ends with " #waiting".
- A date for checking in or following up ("check thursday", "ping him next week") is the when date.

Projects:
- Pick using the name, aliases, description and recent tasks. The speaker doesn't have to say the project name when the topic clearly belongs to one.
- Use confidence "low" when it's a guess between projects or only loosely related.

Dates:
- Relative dates are resolved from today. Weekday names mean the next occurrence (today counts if it is that day).
- "next week" means next Monday. "this weekend" means the coming Saturday. "end of month" means the last day of this month.
- A bare date with no deadline word ("fix pdu friday") is a when date. Words like due, by, deadline make it a due date.

Project list:
${list || "- (none)"}

Examples (assuming today is Monday 2026-11-16 and projects include Configurator and SES):
- "Fix PDU template in configurator tomorrow" -> {"tasks":[{"title":"Fix PDU template","project":"Configurator.md","confidence":"high","when":"2026-11-17"}]}
- "ses netsuite report due friday" -> {"tasks":[{"title":"Finish NetSuite report","project":"SES.md","confidence":"high","due":"2026-11-20"}]}
- "waiting on alex to send back the signed contract, check in thursday" -> {"tasks":[{"title":"Signed contract from Alex #waiting","when":"2026-11-19"}]}
- "okay so call mom, um, and I need to book flights for the offsite, probably wednesday" -> {"tasks":[{"title":"Call mom"},{"title":"Book flights for the offsite","when":"2026-11-18"}]}
- "fix the PDU template tomorrow, and email Dan about the netsuite report. actually the PDU thing is due friday not tomorrow. oh and scratch the Dan one, I'll call him instead" -> {"tasks":[{"title":"Fix PDU template","project":"Configurator.md","confidence":"high","due":"2026-11-20","changes":"tomorrow changed to due Fri"},{"title":"Call Dan about NetSuite report","project":"SES.md","confidence":"high","changes":"email changed to call"}]}
${
  revise
    ? `
Current drafts:
${JSON.stringify(drafts.map(draftForPrompt))}

Instruction: ${JSON.stringify(text)}`
    : `
Input: ${JSON.stringify(text)}`
}`;
}

function parseDate(value: unknown, label: string, warnings: string[]): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const s = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !DateTime.fromISO(s).isValid) {
    warnings.push(`Ignored ${label} "${String(value)}"`);
    return undefined;
  }
  return s;
}

/**
 * Resolves the AI's project reference. Paths are unique, so they win; a title or alias counts
 * only when exactly one project has it, since two folders can hold notes with the same name.
 */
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

/** Pulls the JSON out of a response that may have code fences or chatter around it. */
function extractJson(raw: string): unknown {
  const text = raw.trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.search(/[[{]/);
    const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
    if (start === -1 || end <= start) throw new Error("no JSON");
    return JSON.parse(text.slice(start, end + 1));
  }
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function toDraft(
  item: Record<string, unknown>,
  projects: Project[],
  previous: Map<string, DraftTask>
): DraftTask | null {
  const title = str(item.title);
  if (!title) return null;
  const warnings: string[] = [];
  const prevId = str(item.id);
  const draft: DraftTask = {
    id: prevId && previous.has(prevId) ? prevId : newDraftId(),
    title,
    notes: str(item.notes),
    changes: str(item.changes),
    warnings,
  };

  const projectName = str(item.project);
  if (projectName) {
    const project = findProject(projectName, projects);
    if (!project) {
      warnings.push(`No project "${projectName}"; left in Inbox`);
    } else if (str(item.confidence)?.toLowerCase() === "low") {
      draft.suggestedProjectPath = project.relativePath;
      draft.suggestedProjectTitle = project.title;
    } else {
      draft.projectPath = project.relativePath;
      draft.projectTitle = project.title;
    }
  }
  draft.when = parseDate(item.when ?? item.start, "when date", warnings);
  draft.due = parseDate(item.due, "due date", warnings);
  return draft;
}

/**
 * Validates the AI response. Never trusts it: unknown projects go to Inbox, bad dates are dropped,
 * low-confidence projects become suggestions. Accepts {"tasks":[...]}, a bare array, or a single task object.
 * In revise mode pass the current drafts so their ids are kept.
 */
export function parseAIResponse(raw: string, projects: Project[], current: DraftTask[] = []): ParseResult {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch {
    return { ok: false, tasks: [] };
  }

  let items: unknown[];
  if (Array.isArray(json)) items = json;
  else if (json && typeof json === "object" && Array.isArray((json as { tasks?: unknown }).tasks))
    items = (json as { tasks: unknown[] }).tasks;
  else if (json && typeof json === "object" && "title" in json) items = [json];
  else return { ok: false, tasks: [] };

  const previous = new Map(current.map((d) => [d.id, d]));
  const tasks = items
    .filter((i): i is Record<string, unknown> => !!i && typeof i === "object" && !Array.isArray(i))
    .map((i) => toDraft(i, projects, previous))
    .filter((d): d is DraftTask => d !== null);
  // Two items claiming the same id: only the first keeps it.
  const seen = new Set<string>();
  for (const t of tasks) {
    if (seen.has(t.id)) t.id = newDraftId();
    seen.add(t.id);
  }
  return { ok: true, tasks };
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

/** A plain draft for when AI is off or failed. */
export function typedDraft(title: string, notes?: string): DraftTask {
  return { id: newDraftId(), title: title.trim(), notes: notes?.trim() || undefined, warnings: [] };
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

export function dateToIso(date?: Date | null): string | undefined {
  return date ? DateTime.fromJSDate(date).toISODate() ?? undefined : undefined;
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
  error?: { draft: DraftTask; message: string };
}

/**
 * Writes drafts one at a time. Never in parallel: captureTask reads and rewrites the whole note,
 * so concurrent writes to the same note would drop tasks. Stops at the first failure.
 */
export async function saveDrafts(drafts: DraftTask[], target: SaveTarget): Promise<SaveResult> {
  const savedIds: string[] = [];
  if (drafts.some((d) => !d.projectPath)) {
    try {
      await loadObsidianGlobalFilter(target.rootPath);
      await ensureNote(target.rootPath, target.inboxNotePath);
    } catch (error) {
      const draft = drafts.find((d) => !d.projectPath) as DraftTask;
      return { savedIds, error: { draft, message: error instanceof Error ? error.message : String(error) } };
    }
  }
  for (const draft of saveOrder(drafts, target.position)) {
    try {
      await captureTask(
        target.rootPath,
        draft.projectPath ?? target.inboxNotePath,
        {
          title: draft.title,
          notes: draft.notes,
          when: isoToDate(draft.when),
          due: isoToDate(draft.due),
          created: target.creationDate ? new Date() : null,
        },
        target.heading,
        target.position
      );
      savedIds.push(draft.id);
    } catch (error) {
      return { savedIds, error: { draft, message: error instanceof Error ? error.message : String(error) } };
    }
  }
  return { savedIds };
}
