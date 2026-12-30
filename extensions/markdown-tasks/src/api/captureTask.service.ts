import { promises as fs } from "fs";
import path from "path";
import { DateTime } from "luxon";
import YAML from "yaml";
import { ANY_MARKER, dateToken } from "./dateMarkers";
import { Priority, setPriorityInBody } from "./priority";
import { fenceTracker } from "./fence";
import { withTaskTag } from "./taskTag";
import { updateNote } from "./noteWrite";
import { parsedYAMLFrontmatter, toList } from "./frontmatter";
import { Area, AreaQuery, areaKey, areaMarker, buildAreas, NotePlace, placeOf, withAreaNames } from "./areas";
import { getMarkdownFilePaths } from "./taskRoot";

export interface Project {
  title: string;
  /** Path relative to the tasks folder */
  relativePath: string;
  aliases: string[];
  /** Optional `description` (or `summary`) frontmatter, shown to the AI to help routing */
  description?: string;
  /** Area from the `area` frontmatter, e.g. "Work" */
  area?: string;
  lastModified: number;
}

export interface ProjectQuery extends AreaQuery {
  /** Frontmatter key that marks a note as a project, e.g. "type" */
  property: string;
  /** Value that key must hold (string or list containing it), e.g. "project" */
  value: string;
}

export interface TaskInput {
  title: string;
  notes?: string;
  /** Things' "When", written as the scheduled date */
  when?: Date | null;
  due?: Date | null;
  created?: Date | null;
  priority?: Priority | null;
}

const CLOSED_STATUSES = ["done", "complete", "completed", "archived", "cancelled", "canceled", "dropped"];

/** True when a parsed frontmatter object marks the note as an open project. */
export function isOpenProject(frontmatter: Record<string, unknown> | undefined, query: ProjectQuery): boolean {
  if (!frontmatter || typeof frontmatter !== "object") return false;
  const want = query.value.trim().toLowerCase();
  const values = toList(frontmatter[query.property]).map((v) => v.trim().toLowerCase().replace(/^#/, ""));
  if (!values.includes(want)) return false;
  const status = typeof frontmatter.status === "string" ? frontmatter.status.trim().toLowerCase() : "";
  return !CLOSED_STATUSES.includes(status);
}

function descriptionOf(frontmatter: Record<string, unknown>): string | undefined {
  const value = frontmatter.description ?? frontmatter.summary;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** The open projects in the tasks folder, most recently edited first. */
export async function findProjects(
  rootPath: string,
  query: ProjectQuery,
  excludedFolders: string[] = []
): Promise<Project[]> {
  return (await findPlaces(rootPath, query, excludedFolders)).projects;
}

/**
 * Scans the tasks folder for open projects (most recently edited first) and areas (by name).
 * Areas come from area notes, open projects, and any other note with open tasks and an area.
 * `areasFolder` is where the note of an area that has none yet would go.
 */
export async function findPlaces(
  rootPath: string,
  query: ProjectQuery,
  excludedFolders: string[] = [],
  areasFolder = ""
): Promise<{ projects: Project[]; areas: Area[] }> {
  const files = await getMarkdownFilePaths(rootPath, [...excludedFolders]);
  const projects: Project[] = [];
  const places: (NotePlace & { relativePath: string })[] = [];

  await Promise.all(
    files.map(async (file) => {
      const content = await fs.readFile(file, "utf8");
      if (!content.startsWith("---")) return;
      const frontmatter = parsedYAMLFrontmatter(content);
      const relativePath = path.relative(rootPath, file);
      const isProject = isOpenProject(frontmatter, query);
      const place = placeOf(frontmatter, relativePath, query);
      if (place.areaNote || isProject || content.includes("[ ]")) places.push({ ...place, relativePath });
      if (!isProject) return;
      const stat = await fs.stat(file);
      projects.push({
        title: path.basename(file, path.extname(file)),
        relativePath,
        aliases: toList(frontmatter.aliases ?? frontmatter.alias).filter(Boolean),
        description: descriptionOf(frontmatter),
        area: place.area,
        lastModified: stat.mtimeMs,
      });
    })
  );

  const areas = buildAreas(places, areasFolder);
  return { projects: withAreaNames(projects, areas).sort((a, b) => b.lastModified - a.lastModified), areas };
}

/** Checks a project name typed by the user; returns the cleaned name or throws a readable error. */
export function cleanProjectName(name: string): string {
  const cleaned = name.trim().replace(/\.md$/i, "").trim();
  if (!cleaned) throw new Error("Enter a project name.");
  if (/[/\\:]/.test(cleaned)) throw new Error("Project names can't contain / \\ or :");
  if (cleaned.startsWith(".")) throw new Error("Project names can't start with a dot.");
  return cleaned;
}

/** Creates a note with frontmatter and the tasks heading, inside the tasks folder. Never overwrites one. */
async function createTaskNote(
  rootPath: string,
  relativePath: string,
  properties: Record<string, string>,
  heading: string,
  kind: "project" | "area"
): Promise<void> {
  const root = await fs.realpath(rootPath);
  const target = path.resolve(root, relativePath);
  const outside = (rel: string) =>
    rel === "" || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  if (outside(path.relative(root, target))) throw new Error(`The ${kind} must stay inside the tasks folder.`);

  await fs.mkdir(path.dirname(target), { recursive: true });
  // Re-check after mkdir so a symlinked folder can't point outside the tasks folder.
  if (path.relative(root, await fs.realpath(path.dirname(target))).startsWith("..")) {
    throw new Error(`The ${kind} must stay inside the tasks folder.`);
  }
  const content = `---\n${YAML.stringify(properties)}---\n\n## ${heading || "Tasks"}\n`;
  await fs.writeFile(target, content, { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
    const title = path.basename(relativePath, ".md");
    throw error.code === "EEXIST" ? new Error(`A note named "${title}" already exists there.`) : error;
  });
}

/** Creates an area's note for loose tasks when it doesn't exist yet. */
export async function ensureArea(rootPath: string, area: Area, query: ProjectQuery, heading: string): Promise<void> {
  const file = path.join(rootPath, area.relativePath);
  const existing = await fs.readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  const marker = areaMarker(query);
  if (existing === undefined) {
    const properties = { [query.property]: marker, [query.areaProperty || "area"]: area.name };
    return createTaskNote(rootPath, area.relativePath, properties, heading, "area");
  }
  // An unrelated note with the area's name: adding the task would put it outside the area.
  const place = placeOf(parsedYAMLFrontmatter(existing), area.relativePath, query);
  if (!place.areaNote || areaKey(place.area ?? "") !== area.key) {
    throw new Error(
      `${area.relativePath} isn't the ${area.name} area's note. Add "${query.property}: ${marker}" to it.`
    );
  }
}

/**
 * Creates a project note: frontmatter that marks it as a project, plus the tasks heading.
 * `folder` is relative to the tasks folder ("" for the top level) and is created if missing.
 */
export async function createProject(
  rootPath: string,
  name: string,
  query: ProjectQuery,
  heading: string,
  folder = "",
  area?: string
): Promise<Project> {
  const title = cleanProjectName(name);
  const relativePath = path.normalize(path.join(folder.trim(), `${title}.md`));
  const properties = { [query.property]: query.value, ...(area ? { [query.areaProperty || "area"]: area } : {}) };
  await createTaskNote(rootPath, relativePath, properties, heading, "project");
  return { title, relativePath, aliases: [], area, lastModified: Date.now() };
}

function isoDate(date: Date): string {
  // Local calendar date; toISOString would shift to UTC.
  return DateTime.fromJSDate(date).toISODate() ?? "";
}

/** Builds a task line (scheduled, due, created dates) plus notes as child bullets. */
export function formatTask(input: TaskInput): string {
  const title = input.title.trim().replace(/\s*\r?\n\s*/g, " ");
  if (!title) throw new Error("Enter a task before saving.");

  let body = withTaskTag(title);
  if (input.when) body += ` ${dateToken("scheduled", isoDate(input.when))}`;
  if (input.due) body += ` ${dateToken("due", isoDate(input.due))}`;
  if (input.created) body += ` ${dateToken("created", isoDate(input.created))}`;
  if (input.priority) {
    body = setPriorityInBody(body, input.priority, new RegExp(ANY_MARKER.source, "u"));
  }
  const line = `- [ ] ${body}`;

  const notes = (input.notes ?? "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim() !== "");
  // Each notes line becomes a child bullet; strip a bullet the user typed themselves.
  return [line, ...notes.map((l) => `\t- ${l.trimStart().replace(/^[-*+]\s+/, "")}`)].join("\n");
}

function findHeading(lines: string[], heading: string, start: number): number {
  const target = heading
    .trim()
    .replace(/^#+\s*/, "")
    .toLowerCase();
  const inCode = fenceTracker();
  for (let i = 0; i < lines.length; i++) {
    if (inCode(lines[i]) || i < start) continue;
    const match = lines[i].match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (match && match[1].toLowerCase() === target) return i;
  }
  return -1;
}

function frontmatterEnd(lines: string[]): number {
  if (lines[0]?.trim() !== "---") return 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") return i + 1;
  }
  return 0;
}

export type TaskPosition = "prepend" | "append";

function headingLevel(line: string): number {
  return line.match(/^(#{1,6})\s/)?.[1].length ?? 0;
}

/**
 * Returns `content` with `task` added under `heading`.
 * - prepend: heading, one blank line, new task, then existing items (newest first)
 * - append: after the last line of the section's content, before the next heading
 * Creates the heading at the top of the note body when it doesn't exist.
 */
export function insertTask(content: string, task: string, heading: string, position: TaskPosition = "prepend"): string {
  return insertTaskAt(content, task, heading, position).content;
}

/** Where insertTask put the task: its line, and the range of lines added (start index, count). */
export interface Insertion {
  content: string;
  line: number;
  start: number;
  added: number;
}

/** insertTask, also reporting the task's line so callers can find exactly what was written. */
export function insertTaskAt(
  content: string,
  task: string,
  heading: string,
  position: TaskPosition = "prepend"
): Insertion {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const bodyStart = frontmatterEnd(lines);
  const headingIndex = findHeading(lines, heading, bodyStart);
  const taskLines = task.split("\n");
  const headingText = heading.trim().replace(/^#+\s*/, "");

  if (headingIndex === -1) {
    const rest = lines.slice(bodyStart);
    while (rest.length && rest[0].trim() === "") rest.shift();
    const block = [`## ${headingText}`, "", ...taskLines];
    const out = [...lines.slice(0, bodyStart), ...block, ...(rest.length ? ["", ...rest] : [""])];
    return { content: out.join(eol), line: bodyStart + 2, start: bodyStart, added: out.length - lines.length };
  }

  if (position === "append") {
    // Section ends at the next heading of the same or higher level (outside code fences)
    const level = headingLevel(lines[headingIndex]);
    let end = lines.length;
    const inCode = fenceTracker();
    for (let i = headingIndex + 1; i < lines.length; i++) {
      if (inCode(lines[i])) continue;
      const l = headingLevel(lines[i]);
      if (l > 0 && l <= level) {
        end = i;
        break;
      }
    }
    let last = end - 1;
    while (last > headingIndex && lines[last].trim() === "") last--;
    if (last > headingIndex) {
      const isListContent = /^\s*([-*+]|\d+[.)])\s/.test(lines[last]) || /^\s+\S/.test(lines[last]);
      const inserted = isListContent ? taskLines : ["", ...taskLines];
      lines.splice(last + 1, 0, ...inserted);
      return {
        content: lines.join(eol),
        line: last + 1 + inserted.length - taskLines.length,
        start: last + 1,
        added: inserted.length,
      };
    }
    // Empty section: fall through to the prepend layout
  }

  // First non-blank line after the heading
  let next = headingIndex + 1;
  while (next < lines.length && lines[next].trim() === "") next++;
  const nextIsListItem = next < lines.length && /^\s*([-*+]|\d+[.)])\s/.test(lines[next]);

  // Always: heading, one blank line, new task, then whatever followed.
  const insert = ["", ...taskLines];
  if (next < lines.length && !nextIsListItem) insert.push("");
  const before = lines.length;
  lines.splice(headingIndex + 1, next - headingIndex - 1, ...insert);
  return { content: lines.join(eol), line: headingIndex + 2, start: headingIndex + 1, added: lines.length - before };
}

/** Resolves a root-relative Markdown path, refusing anything outside the tasks folder. */
export async function resolveNote(rootPath: string, relativePath: string): Promise<string> {
  if (!relativePath.trim()) throw new Error("No target note configured.");
  if (path.isAbsolute(relativePath)) throw new Error("The note path must be relative to the tasks folder.");
  if (path.extname(relativePath).toLowerCase() !== ".md") throw new Error("The target must be a Markdown (.md) file.");

  const root = await fs.realpath(rootPath);
  const note = await fs.realpath(path.resolve(root, relativePath));
  const relative = path.relative(root, note);
  if (relative === "" || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("The target note must stay inside the tasks folder.");
  }
  if (!(await fs.stat(note)).isFile()) throw new Error("The target must be an existing Markdown file.");
  return note;
}

/**
 * Creates an empty note at `relativePath` when it doesn't exist yet (used for the Inbox).
 * Same path rules as resolveNote: relative, .md, and inside the tasks folder.
 */
export async function ensureNote(rootPath: string, relativePath: string): Promise<void> {
  if (!relativePath.trim()) throw new Error("No target note configured.");
  if (path.isAbsolute(relativePath)) throw new Error("The note path must be relative to the tasks folder.");
  if (path.extname(relativePath).toLowerCase() !== ".md") throw new Error("The target must be a Markdown (.md) file.");
  const root = await fs.realpath(rootPath);
  const target = path.resolve(root, relativePath);
  const lexical = path.relative(root, target);
  const outside = (rel: string) => rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  if (lexical === "" || outside(lexical)) {
    throw new Error("The target note must stay inside the tasks folder.");
  }
  try {
    await fs.access(target);
    return;
  } catch {
    // Missing: create it below.
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  // Re-check after mkdir so a symlinked folder can't point outside the tasks folder.
  const parent = path.relative(root, await fs.realpath(path.dirname(target)));
  if (outside(parent)) throw new Error("The target note must stay inside the tasks folder.");
  await fs.writeFile(target, "", { flag: "wx" }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
}

export async function captureTask(
  rootPath: string,
  relativeNotePath: string,
  input: TaskInput,
  heading: string,
  position: TaskPosition = "prepend"
): Promise<Omit<Insertion, "content">> {
  const task = formatTask(input);
  const note = await resolveNote(rootPath, relativeNotePath);
  let where: Omit<Insertion, "content"> = { line: -1, start: -1, added: 0 };
  await updateNote(note, (content) => {
    const { content: next, ...rest } = insertTaskAt(content, task, heading || "Tasks", position);
    where = rest;
    return next;
  });
  return where;
}
