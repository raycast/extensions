import fs from "fs";
import path from "path";
import { expandPath, isWindows } from "@/lib/platform";
import { getSettings } from "@/lib/preferences";

export interface Project {
  name: string;
  path: string;
  root: string;
}

export class ProjectError extends Error {}

async function realDir(value: string): Promise<string | undefined> {
  try {
    const real = await fs.promises.realpath(value);
    const stat = await fs.promises.stat(real);
    return stat.isDirectory() ? real : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Both paths come from realpath, which returns a folder's on-disk case on macOS, so they
 * are compared exactly there: folding case would let `Trusted` stand for `trusted` on a
 * case-sensitive volume. Windows file systems ignore case, so its paths are folded.
 */
function folderKey(value: string): string {
  const normalized = path.normalize(value);
  return isWindows ? normalized.toLowerCase() : normalized;
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(folderKey(root), folderKey(target));
  if (path.isAbsolute(relative)) return false;
  return relative !== ".." && !relative.startsWith(`..${path.sep}`);
}

/** The configured project roots that exist, as real paths. */
export async function getRoots(): Promise<string[]> {
  const { projectRoots } = getSettings();
  const roots = await Promise.all(projectRoots.map(realDir));
  return roots.filter((entry): entry is string => Boolean(entry));
}

/**
 * Checks that a folder is inside one of the project roots, comparing real paths
 * (symlinks resolved, case-insensitive on Windows only). Returns the
 * folder's real path. This is the single gate every way of starting a run goes through.
 */
export async function assertAllowedFolder(folder: string): Promise<string> {
  const roots = await getRoots();
  if (roots.length === 0) {
    throw new ProjectError("None of the configured project roots exists. Check the Project Roots preference.");
  }
  const real = await realDir(path.resolve(expandPath(folder)));
  if (!real) throw new ProjectError(`Folder not found: ${folder}`);
  if (!roots.some((root) => isInside(root, real))) {
    throw new ProjectError(`${real} is outside the allowed project roots (${roots.join(", ")}).`);
  }
  return real;
}

/** Direct subfolders of every project root, hidden folders excluded. */
export async function listProjects(): Promise<Project[]> {
  const roots = await getRoots();
  const projects: Project[] = [];
  for (const root of roots) {
    let entries: fs.Dirent[] = [];
    try {
      entries = await fs.promises.readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(root, entry.name);
      if (entry.isDirectory() || (entry.isSymbolicLink() && (await realDir(full)))) {
        projects.push({ name: entry.name, path: full, root });
      }
    }
  }
  return projects.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

function looksLikePath(value: string): boolean {
  return path.isAbsolute(value) || /^[~%.]/.test(value) || value.includes("/") || value.includes("\\");
}

/**
 * Resolves what a user or Raycast AI calls a project (a folder name such as
 * "radarr-raycast", or a path) to an allowed real folder.
 */
export async function resolveProject(input: string): Promise<string> {
  const value = input.trim();
  if (!value) throw new ProjectError("No project given.");
  if (looksLikePath(value)) return assertAllowedFolder(value);

  const projects = await listProjects();
  const wanted = value.toLowerCase();
  const exact = projects.filter((project) => project.name.toLowerCase() === wanted);
  const matches = exact.length > 0 ? exact : projects.filter((project) => project.name.toLowerCase().includes(wanted));

  if (matches.length === 1) return assertAllowedFolder(matches[0].path);
  if (matches.length > 1) {
    const names = matches.slice(0, 10).map((project) => project.path);
    throw new ProjectError(`"${value}" matches several projects: ${names.join(", ")}. Name one of them exactly.`);
  }
  const available = projects
    .slice(0, 25)
    .map((project) => project.name)
    .join(", ");
  throw new ProjectError(`No project named "${value}" in the project roots. Available: ${available || "none"}.`);
}
