// The Eidos workspaces this machine knows (Raycast Extension REQ1, REQ10): the files the app lists in workspaces.json, in
// its own folder beside projects.json, each read for its name and its projects. Only `workspaces[].file` and
// `workspaces[].opened` are read from the list, and `eidos_workspace`, `name`, `look`, and `projects[].name` and
// `projects[].path` from each file: the contract the CLI and the app keep.
import { readFileSync } from "node:fs";
import path from "node:path";
import { workspaceLook, type Look } from "./looks";

export const WORKSPACE_EXTENSION = ".eidos-workspace";

// the newest workspace file format this extension reads; a file of a later one is left out, as an older app refuses it
const FORMAT = 1;

export interface Workspace {
  // the workspace file, absolute
  file: string;
  name: string;
  // when Eidos MD last opened it, as an ISO time; null when the list gives none
  opened: string | null;
  // the names of its projects, in the file's order
  projects: string[];
  // its own look, as the Launcher draws it
  look: Look;
}

// The workspace's name from its file alone: Eidos Home.eidos-workspace is Eidos Home.
export function workspaceNameOf(file: string): string {
  return path.basename(file, WORKSPACE_EXTENSION);
}

// What one workspace file holds; null for a file that is missing, is not a workspace, or was written in a later format.
export function readWorkspace(file: string): Workspace | null {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const held = raw as { eidos_workspace?: unknown; name?: unknown; projects?: unknown };
  if (typeof held.eidos_workspace !== "number" || held.eidos_workspace > FORMAT) return null;
  const name = typeof held.name === "string" && held.name.trim() !== "" ? held.name.trim() : workspaceNameOf(file);
  const projects: string[] = [];
  for (const entry of Array.isArray(held.projects) ? held.projects : []) {
    if (typeof entry !== "object" || entry === null) continue;
    const { name: named, path: where } = entry as { name?: unknown; path?: unknown };
    if (typeof named === "string" && named.trim() !== "") projects.push(named.trim());
    else if (typeof where === "string" && where.trim() !== "") projects.push(path.basename(where.trim()));
  }
  return { file, name, opened: null, projects, look: workspaceLook(raw, file, name) };
}

// The workspaces the app lists, most recently opened first, each once. A list that is missing or broken gives none,
// and a listed file that cannot be read as a workspace is left out.
export function knownWorkspaces(dataDir: string): Workspace[] {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(dataDir, "workspaces.json"), "utf8"));
  } catch {
    return [];
  }
  const listed = typeof raw === "object" && raw !== null ? (raw as { workspaces?: unknown }).workspaces : undefined;
  if (!Array.isArray(listed)) return [];
  const seen = new Set<string>();
  const out: Workspace[] = [];
  for (const entry of listed) {
    if (typeof entry !== "object" || entry === null) continue;
    const { file, opened } = entry as { file?: unknown; opened?: unknown };
    if (typeof file !== "string" || !path.isAbsolute(file) || !file.endsWith(WORKSPACE_EXTENSION)) continue;
    const key = path.resolve(file);
    if (seen.has(key)) continue;
    seen.add(key);
    const workspace = readWorkspace(key);
    if (workspace) out.push({ ...workspace, opened: typeof opened === "string" ? opened : null });
  }
  return out.sort((a, b) => (b.opened ?? "").localeCompare(a.opened ?? ""));
}
