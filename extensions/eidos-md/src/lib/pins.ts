// What a person pins in Open Project and Search Project (Raycast Extension REQ1, REQ3): projects and workspaces, kept by
// their absolute paths in the order pinned, in Raycast's own storage and nothing of Eidos's (REQ15). A pin whose
// project or workspace is gone is kept, and simply not shown, so it comes back with its folder.
import type { Project } from "./projects";
import type { Workspace } from "./workspaces";

export type Shown = "all" | "projects" | "workspaces";

export type Row =
  { kind: "project"; path: string; project: Project } | { kind: "workspace"; path: string; workspace: Workspace };

export interface Sections {
  pinned: Row[];
  starred: Row[];
  workspaces: Row[];
  projects: Row[];
}

// Pinned last when it was not pinned, unpinned when it was.
export function togglePin(pins: string[], target: string): string[] {
  return pins.includes(target) ? pins.filter((pin) => pin !== target) : [...pins, target];
}

// Where a pin can move among the pins as shown: never past a pin that is not listed, which would look like no move.
export function canMovePin(shown: string[], target: string, by: -1 | 1): boolean {
  const at = shown.indexOf(target);
  if (at === -1) return false;
  const to = at + by;
  return to >= 0 && to < shown.length;
}

// A pin moved one place among the pins as shown: it trades places with the shown pin beside it, and the pins that are
// not listed keep theirs.
export function movePin(pins: string[], shown: string[], target: string, by: -1 | 1): string[] {
  if (!canMovePin(shown, target, by)) return pins;
  const neighbor = shown[shown.indexOf(target) + by];
  const from = pins.indexOf(target);
  if (neighbor === undefined) return pins;
  const to = pins.indexOf(neighbor);
  if (from === -1 || to === -1) return pins;
  const out = [...pins];
  out[from] = neighbor;
  out[to] = target;
  return out;
}

// Open Project's sections, each project and workspace in exactly one: the pins in pin order, the projects starred in
// the app, the workspaces, then the other projects in the order they came. The type filter applies to every section.
export function openSections(projects: Project[], workspaces: Workspace[], pins: string[], shown: Shown): Sections {
  const rows: Row[] = [];
  if (shown !== "workspaces")
    rows.push(...projects.map((project): Row => ({ kind: "project", path: project.root, project })));
  if (shown !== "projects")
    rows.push(...workspaces.map((workspace): Row => ({ kind: "workspace", path: workspace.file, workspace })));
  const byPath = new Map(rows.map((row) => [row.path, row]));
  const pinned = pins.flatMap((pin) => {
    const row = byPath.get(pin);
    return row ? [row] : [];
  });
  const rest = rows.filter((row) => !pins.includes(row.path));
  return {
    pinned,
    starred: rest.filter((row) => row.kind === "project" && row.project.starred),
    workspaces: rest.filter((row) => row.kind === "workspace"),
    projects: rest.filter((row) => row.kind === "project" && !row.project.starred),
  };
}

// Search Project's list of projects: the pinned ones first, in pin order, then the rest in the order they came.
export function pinnedFirst(projects: Project[], pins: string[]): { pinned: Project[]; rest: Project[] } {
  const pinned = pins.flatMap((pin) => projects.filter((project) => project.root === pin));
  return { pinned, rest: projects.filter((project) => !pins.includes(project.root)) };
}
