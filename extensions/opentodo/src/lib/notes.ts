import { format } from "date-fns";
import type { OpenTodoClient } from "../api/client";
import type { MeResponse, Note, Project, Task, Workspace } from "../api/types";
import { isEncryptedValue, requireWritableText, safeText } from "./e2ee";
import {
  getWriteWorkspaceId,
  isWorkspaceFeatureEnabled,
  WorkspacePartitioner,
} from "./workspaces";

interface CaptureInput {
  title: string;
  body?: string;
  day?: string;
  confirmDailyCreation?: () => Promise<boolean>;
}

export function sortNotes(notes: Note[], favourites?: string[]) {
  const order = new Map(
    (Array.isArray(favourites) ? favourites : []).map((key, i) => [key, i]),
  );
  const rank = (note: Note) => order.get("note:" + note.id) ?? order.size;
  return [...notes].sort(
    (a, b) =>
      Number(!!b.pinned) - Number(!!a.pinned) ||
      (a.pinned ? rank(a) - rank(b) : 0) ||
      (b.updated_at ?? b.created_at ?? 0) - (a.updated_at ?? a.created_at ?? 0),
  );
}

type CaptureMetadata = {
  me: MeResponse | null;
  workspaces: Workspace[];
  projects: Project[];
};

// A Quick Capture target is either an exact title or a specific pin chosen
// in Raycast. Never turn a missing or ambiguous pin into a new note.
export async function appendToPin(
  client: OpenTodoClient,
  meta: CaptureMetadata,
  workspaceId: string,
  target: string | Note,
  body: string,
) {
  if (!body.trim()) throw new Error("Enter text to append.");
  const workspace = meta.workspaces.find((w) => w.id === workspaceId);
  if (!workspace || !isWorkspaceFeatureEnabled(workspace, "notes"))
    throw new Error("Notes are unavailable in this workspace.");
  if (client.isWorkspaceScopedToken)
    throw new Error("Appending requires an account-wide Full token.");
  await client.requireFeature("pins");
  const partitioner = new WorkspacePartitioner(
    meta.workspaces,
    meta.projects,
    [],
  );
  const here = (n: Note) =>
    !n.deleted_at &&
    n.pinned &&
    partitioner.getNoteWriteWorkspaceId(n) === workspaceId;
  let selected: Note;
  if (typeof target === "string") {
    const notes = await client.listNotes();
    const matches = notes.filter(
      (n) =>
        here(n) &&
        !isEncryptedValue(n.title) &&
        n.title?.trim().toLowerCase() === target.trim().toLowerCase(),
    );
    if (matches.length !== 1)
      throw new Error(
        matches.length
          ? "Multiple pins match. Use pin: to choose a note."
          : "No matching pin in this workspace. Use pin: to choose a note.",
      );
    selected = matches[0];
  } else selected = target;
  const note = await client.getNote(selected.id);
  if (
    !here(note) ||
    note.title !== selected.title ||
    note.project_id !== selected.project_id
  )
    throw new Error("The pin changed or moved. Choose it again.");
  requireWritableText(await client.getMe(), note.title, note.description);
  await client.appendNote(note.id, body.trim());
  return { note, outcome: "appended" as const };
}

export async function captureNote(
  client: OpenTodoClient,
  meta: CaptureMetadata,
  workspace: Workspace,
  { title, body, day, confirmDailyCreation }: CaptureInput,
): Promise<
  | { note: Note; outcome: "created" | "ready" | "appended" | "exists" }
  | undefined
> {
  if (!isWorkspaceFeatureEnabled(workspace, "notes")) {
    throw new Error("Notes are disabled in this workspace.");
  }
  requireWritableText(meta.me);
  if (!day) {
    const workspaceId = getWriteWorkspaceId(workspace, {
      isScopedToken: client.isWorkspaceScopedToken,
    });
    const note = await client.createNote({
      title,
      ...(body?.trim() ? { description: body } : {}),
      ...(workspaceId ? { workspace_id: workspaceId } : {}),
    });
    return { note, outcome: "created" };
  }

  // OpenTodo assigns the project and template for the account's daily note.
  const matches = (await client.listNotes()).filter(
    (n) => !n.deleted_at && n.day === day,
  );
  if (matches.length > 1)
    throw new Error(
      "Multiple daily notes match today. Open the correct note in OpenTodo.",
    );
  const existing = matches[0];
  if (client.isWorkspaceScopedToken && (!existing || body?.trim())) {
    throw new Error(
      "Creating or appending to a daily note requires an account-wide token. Open the daily note in OpenTodo.",
    );
  }
  if (!existing && confirmDailyCreation && !(await confirmDailyCreation()))
    return;
  const note = existing ?? (await client.getOrCreateDailyNote(day));
  const partitioner = new WorkspacePartitioner(
    meta.workspaces,
    meta.projects,
    [],
  );
  if (partitioner.getNoteWriteWorkspaceId(note) !== workspace.id) {
    throw new Error(
      "Today's daily note is outside the selected workspace. Switch workspaces or open it in OpenTodo. No text was sent.",
    );
  }
  if (!body?.trim()) return { note, outcome: existing ? "exists" : "ready" };
  requireWritableText(meta.me, note.description);
  await client.appendNote(note.id, body);
  return { note, outcome: "appended" };
}

export interface NoteLinkRef {
  kind: "note" | "task" | "project";
  id: string;
  label: string;
}

const OPENTODO_LINK_RE =
  /\[([^\]]+)\]\(\?(note|task|project)=([a-zA-Z0-9_-]+)\)/g;

export function extractNoteLinks(
  markdown: string | null | undefined,
): NoteLinkRef[] {
  if (!markdown) return [];
  const refs: NoteLinkRef[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  OPENTODO_LINK_RE.lastIndex = 0;
  while ((match = OPENTODO_LINK_RE.exec(markdown)) !== null) {
    const key = `${match[2]}:${match[3]}`;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push({
        label: match[1],
        kind: match[2] as NoteLinkRef["kind"],
        id: match[3],
      });
    }
  }
  return refs;
}

export interface BacklinkItem {
  sourceKind: "note" | "task" | "project";
  sourceId: string;
  sourceTitle: string;
}

/**
 * Finds all notes, tasks, and projects linking to the given note ID (OpenTodo Linked References).
 */
export function findBacklinksForNote(
  targetNoteId: string,
  notes: Note[],
  tasks: Task[],
  projects: Project[],
): BacklinkItem[] {
  const results: BacklinkItem[] = [];
  const needle = `?note=${targetNoteId}`;

  for (const note of notes) {
    if (note.id === targetNoteId || note.deleted_at) continue;
    if (note.description?.includes(needle)) {
      results.push({
        sourceKind: "note",
        sourceId: note.id,
        sourceTitle: safeText(note.title, "Untitled Note"),
      });
    }
  }

  for (const task of tasks) {
    if (task.deleted_at) continue;
    if (task.description?.includes(needle)) {
      results.push({
        sourceKind: "task",
        sourceId: task.id,
        sourceTitle: safeText(task.title, "Untitled Task"),
      });
    }
  }

  for (const project of projects) {
    if (project.deleted_at) continue;
    if (project.description?.includes(needle)) {
      results.push({
        sourceKind: "project",
        sourceId: project.id,
        sourceTitle: safeText(project.name, "Untitled Project"),
      });
    }
  }

  return results;
}

/**
 * Expands OpenTodo note template placeholders: {{date}}, {{weekday}}, {{time}}, {{title}}.
 */
export function expandNoteTemplate(
  templateBody: string,
  title: string,
  now: Date = new Date(),
): string {
  const replacements: Record<string, string> = {
    date: format(now, "yyyy-MM-dd"),
    weekday: format(now, "EEEE"),
    time: format(now, "HH:mm"),
    title,
  };
  return templateBody.replace(
    /\{\{(date|weekday|time|title)\}\}/gi,
    (_, key: string) => {
      return replacements[key.toLowerCase()] ?? "";
    },
  );
}

export function renderNoteMarkdownForPreview(note: Note): string {
  const title = safeText(note.title, "Untitled Note");
  const body = safeText(note.description, "");
  const appends = (note.appends ?? [])
    .map((a) => safeText(a.text))
    .filter(Boolean)
    .join("\n\n");

  const parts = [`# ${title}`];
  if (body) parts.push(body);
  if (appends) parts.push("---\n\n" + appends);
  if (!body && !appends) parts.push("*Empty note*");
  return parts.join("\n\n");
}
