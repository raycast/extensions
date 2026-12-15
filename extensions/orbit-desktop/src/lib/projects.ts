import { isAbsolute } from "node:path";
import { withOrbit, type Connection } from "./client.ts";
import type { Project } from "./orbit.ts";

export interface Task {
  id: string;
  title: string;
  description: string;
  tags: string[];
}
export interface Column {
  id: string;
  name: string;
  tasks: Task[];
}
export interface Document {
  id: string;
  title: string;
  body: string;
}
export interface ProjectDetails {
  id: string;
  name: string;
  revision: number;
  scratchpad: string;
  icon_type: string;
  icon_emoji: string | null;
  folders: { id: string; path: string }[];
  repositories: { id: string; name: string; remote_url: string }[];
  links: { id: string; label: string; url: string }[];
  documents: Document[];
  board: Column[];
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Orbit returned invalid project content.");
  return value as Record<string, unknown>;
}
function text(value: unknown): string {
  if (typeof value !== "string")
    throw new Error("Orbit returned invalid project text.");
  return value;
}
function id(value: unknown): string {
  const result = text(value);
  if (!uuid.test(result))
    throw new Error("Orbit returned an invalid content ID.");
  return result;
}
function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value))
    throw new Error("Orbit returned an invalid content list.");
  return value.map(object);
}

export function parseProjectDetails(
  value: unknown,
  expectedId: string,
): ProjectDetails {
  const data = object(value);
  if (
    id(data.id) !== expectedId ||
    typeof data.revision !== "number" ||
    !Number.isSafeInteger(data.revision) ||
    data.revision < 1
  )
    throw new Error("Orbit returned an invalid project revision.");
  return {
    id: expectedId,
    name: text(data.name),
    revision: data.revision,
    scratchpad: data.scratchpad === null ? "" : text(data.scratchpad),
    icon_type: typeof data.icon_type === "string" ? data.icon_type : "initials",
    icon_emoji: typeof data.icon_emoji === "string" ? data.icon_emoji : null,
    folders: records(data.folders).map((folder) => {
      const path = text(folder.path);
      if (!isAbsolute(path))
        throw new Error("Orbit returned a relative folder path.");
      return { id: id(folder.id), path };
    }),
    repositories: records(data.repositories).map((repository) => ({
      id: id(repository.id),
      name:
        typeof repository.name === "string"
          ? repository.name
          : text(repository.remote_url),
      remote_url: text(repository.remote_url),
    })),
    links: records(data.links).map((link) => ({
      id: id(link.id),
      label: text(link.label),
      url: text(link.url),
    })),
    documents: records(data.documents).map((document) => ({
      id: id(document.id),
      title: text(document.title),
      body: document.body === null ? "" : text(document.body),
    })),
    board: records(data.board).map((column) => ({
      id: id(column.id),
      name: text(column.name),
      tasks: records(column.tasks).map((task) => ({
        id: id(task.id),
        title: text(task.title),
        description: task.description === null ? "" : text(task.description),
        tags: Array.isArray(task.tags) ? task.tags.map(text) : [],
      })),
    })),
  };
}

export function readProject(
  connection: Connection,
  projectId: string,
  signal?: AbortSignal,
): Promise<ProjectDetails> {
  return withOrbit(
    connection,
    async (call) =>
      parseProjectDetails(
        await call("read-project-tool", { project_id: id(projectId) }),
        projectId,
      ),
    signal,
  );
}

export async function createTask(
  connection: Connection,
  projectId: string,
  columnId: string,
  title: string,
  description: string,
): Promise<void> {
  if (!title.trim() || Array.from(title.trim()).length > 255)
    throw new Error("Enter a task title of 1–255 characters.");
  if (Array.from(description).length > 10_000)
    throw new Error("Task descriptions can contain up to 10,000 characters.");
  await withOrbit(connection, async (call) => {
    const project = parseProjectDetails(
      await call("read-project-tool", { project_id: id(projectId) }),
      projectId,
    );
    if (!project.board.some((column) => column.id === columnId))
      throw new Error(
        "That task column is no longer available. Reload the project and choose another.",
      );
    await call("manage-board-tool", {
      project_id: projectId,
      revision: project.revision,
      action: "task.save",
      column_id: columnId,
      title: title.trim(),
      description: description || null,
    });
  });
}

export function appendNotes(baseline: string, addition: string): string {
  if (!addition.trim()) throw new Error("Enter some text to append.");
  const separator =
    !baseline || baseline.endsWith("\n\n")
      ? ""
      : baseline.endsWith("\n")
        ? "\n"
        : "\n\n";
  const result = baseline + separator + addition;
  if (Array.from(result).length > 50_000)
    throw new Error(
      "The combined scratchpad would exceed Orbit's 50,000-character limit.",
    );
  return result;
}

export async function appendScratchpad(
  connection: Connection,
  projectId: string,
  addition: string,
): Promise<void> {
  if (!addition.trim()) throw new Error("Enter some text to append.");
  await withOrbit(connection, async (call) => {
    const project = parseProjectDetails(
      await call("read-project-tool", { project_id: id(projectId) }),
      projectId,
    );
    await call("manage-project-tool", {
      action: "scratchpad",
      project_id: projectId,
      revision: project.revision,
      baseline: project.scratchpad,
      scratchpad: appendNotes(project.scratchpad, addition),
    });
  });
}

export function resourceUrl(
  value: string,
  repository = false,
): string | undefined {
  try {
    if (/\s|\\/.test(value)) return;
    let candidate = value;
    if (repository) {
      const ssh = value.match(/^[\w.-]+@([a-zA-Z0-9.-]+):([\w./~-]+)$/);
      if (ssh) candidate = `https://${ssh[1]}/${ssh[2]}`;
      const parsed = new URL(candidate);
      if (parsed.protocol === "ssh:") {
        candidate = `https://${parsed.hostname}${parsed.pathname}`;
      }
    }
    const url = new URL(candidate);
    if (
      !(
        repository
          ? ["https:", "http:"]
          : ["https:", "http:", "mailto:", "tel:", "vscode:", "phpstorm:"]
      ).includes(url.protocol) ||
      url.username ||
      url.password ||
      (!url.host && !url.pathname)
    )
      return;
    if (repository) url.pathname = url.pathname.replace(/\.git\/?$/, "");
    return url.href;
  } catch {
    return;
  }
}

export interface ContentItem {
  id: string;
  kind: "task" | "document";
  title: string;
  body: string;
  project: Project;
  column?: string;
  tags: string[];
}
export function projectContent(projects: Project[]): ContentItem[] {
  return projects.flatMap((project) => {
    if (!project.details) return [];
    return [
      ...project.details.documents.map((document): ContentItem => ({
        ...document,
        kind: "document",
        project,
        tags: [],
      })),
      ...project.details.board.flatMap((column) =>
        column.tasks.map((task): ContentItem => ({
          id: task.id,
          title: task.title,
          body: task.description,
          kind: "task",
          project,
          column: column.name,
          tags: task.tags,
        })),
      ),
    ];
  });
}
