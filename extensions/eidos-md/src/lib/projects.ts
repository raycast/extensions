// The Eidos projects this machine knows (Raycast Extension REQ1): the ones in the machine's project registry, kept in
// Eidos MD's folder as projects.json (REQ10, Project Registry REQ13), the ones in the projects folder, and the folders
// named in the extension's preferences.
import { existsSync, readFileSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { parse } from "yaml";
import { projectLook, type Look } from "./looks";

export interface Project {
  root: string;
  name: string;
  // when Eidos MD last opened it, as an ISO time; null for one found only in a folder
  opened: string | null;
  // starred in the app's project registry
  starred: boolean;
  // its own look, as the Launcher draws it
  look: Look;
}

const SKIPPED = new Set(["node_modules", "dist"]);

// Where Eidos MD keeps what belongs to no project, as the CLI's appDataDir has it.
export function appDataDir(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (env.EIDOS_APP_DATA) return path.resolve(env.EIDOS_APP_DATA);
  if (platform === "win32") return path.join(env.APPDATA ?? path.join(homedir(), "AppData", "Roaming"), "eidosmd");
  return path.join(homedir(), "Library", "Application Support", "eidosmd");
}

export function isProject(folder: string): boolean {
  return (
    existsSync(path.join(folder, ".eidos", "Framework.yaml")) || existsSync(path.join(folder, ".eidos", "Framework.md"))
  );
}

// The machine's project registry, starred first, then most recently opened first. Only `projects[].root`,
// `projects[].opened`, and `projects[].starred` are read: that is the contract the CLI and the app keep (REQ10). null
// when the file is missing or unreadable, so an app from before the registry still gives its recent list.
export function registeredProjects(dataDir: string): Array<{ root: string; opened: string; starred: boolean }> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(dataDir, "projects.json"), "utf8"));
  } catch {
    return null;
  }
  const listed = typeof raw === "object" && raw !== null ? (raw as { projects?: unknown }).projects : undefined;
  if (!Array.isArray(listed)) return null;
  const entries: Array<{ root: string; opened: string; starred: boolean }> = [];
  for (const entry of listed) {
    if (typeof entry !== "object" || entry === null) continue;
    const { root, opened, added, starred } = entry as {
      root?: unknown;
      opened?: unknown;
      added?: unknown;
      starred?: unknown;
    };
    if (typeof root !== "string" || !path.isAbsolute(root)) continue;
    const when = typeof opened === "string" ? opened : typeof added === "string" ? added : null;
    if (when) entries.push({ root, opened: when, starred: starred === true });
  }
  entries.sort((a, b) => Number(b.starred) - Number(a.starred) || b.opened.localeCompare(a.opened));
  return entries;
}

// The app's recent list from before the registry, newest first, read only when there is no registry. Only
// `recent[].root` and `recent[].opened` are read. A file that is missing or unreadable gives none.
export function recentProjects(dataDir: string): Array<{ root: string; opened: string }> {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(dataDir, "state.json"), "utf8"));
  } catch {
    return [];
  }
  if (typeof raw !== "object" || raw === null) return [];
  const recent = (raw as { recent?: unknown }).recent;
  if (!Array.isArray(recent)) return [];
  const entries: Array<{ root: string; opened: string }> = [];
  for (const entry of recent) {
    if (typeof entry !== "object" || entry === null) continue;
    const { root, opened } = entry as { root?: unknown; opened?: unknown };
    if (typeof root === "string" && typeof opened === "string") entries.push({ root, opened });
  }
  return entries;
}

// The projects folder (The Desktop App REQ37): Documents/Eidos unless the person chose another, which the app keeps as
// `projects_folder` in its preferences.yaml.
export function projectsFolder(dataDir: string, home: string = homedir()): string {
  const fallback = path.join(home, "Documents", "Eidos");
  let text: string;
  try {
    text = readFileSync(path.join(dataDir, "preferences.yaml"), "utf8");
  } catch {
    return fallback;
  }
  const line = /^projects_folder:[ \t]*(.*)$/m.exec(text);
  const value = line?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
  if (value === "" || value === "null" || value === "~") return fallback;
  const whole = value.replace(/^~(?=$|[\\/])/, home);
  return path.isAbsolute(whole) ? path.normalize(whole) : fallback;
}

// The projects in and beneath a folder, to `depth` levels; a project's own folders are not searched further, and
// node_modules, dist, and dot-folders never are.
export async function projectsBeneath(folder: string, depth: number): Promise<string[]> {
  if (isProject(folder)) return [folder];
  if (depth === 0) return [];
  let names: string[];
  try {
    names = await readdir(folder);
  } catch {
    return [];
  }
  const children = names
    .filter((name) => !name.startsWith(".") && !SKIPPED.has(name))
    .map((name) => path.join(folder, name));
  const found = await Promise.all(
    children.map(async (child) => {
      const isFolder = await stat(child).then(
        (info) => info.isDirectory(),
        () => false,
      );
      return isFolder ? projectsBeneath(child, depth - 1) : [];
    }),
  );
  return found.flat();
}

// The person's Project Folders, as kept: each folder once, by its whole path, in the order added.
export function withFolders(held: string[], added: string[]): string[] {
  const out = [...held];
  for (const folder of added.map((one) => path.resolve(one))) if (!out.includes(folder)) out.push(folder);
  return out;
}

// A folder as Raycast's own settings show one: the home folder as `~`.
export function shownFolder(folder: string, home: string = homedir()): string {
  if (folder === home) return "~";
  return folder.startsWith(home + path.sep) ? `~${folder.slice(home.length)}` : folder;
}

// A project's shared settings, parsed once for its name and its look; null when there are none yet or they do not parse,
// and then the text alone, so a name still comes from a file the parser refuses.
function projectSettings(root: string): { parsed: unknown; text: string } | null {
  let text: string;
  try {
    text = readFileSync(path.join(root, ".eidos", "plugins", "eidosmd", "settings.yaml"), "utf8");
  } catch {
    return null;
  }
  try {
    return { parsed: parse(text), text };
  } catch {
    return { parsed: null, text };
  }
}

function productOf(settings: { parsed: unknown; text: string } | null): string | null {
  if (!settings) return null;
  let product: unknown;
  if (typeof settings.parsed === "object" && settings.parsed !== null) {
    product = (settings.parsed as { product?: unknown }).product;
  } else {
    product = /^product:[ \t]*(.*)$/m
      .exec(settings.text)?.[1]
      ?.trim()
      .replace(/^(["'])(.*)\1$/, "$2");
    if (product === "null" || product === "~") product = null;
  }
  if (typeof product === "number") return String(product);
  return typeof product === "string" && product.trim() !== "" ? product.trim() : null;
}

// A project's name as the app's tab shows it, the product its settings name, else its repository's folder, else its
// own; and its look, from the same settings.
export function projectNameAndLook(root: string): { name: string; look: Look } {
  const settings = projectSettings(root);
  const name = productOf(settings) ?? path.basename(repositoryOf(root) ?? root);
  return { name, look: projectLook(settings?.parsed, root, name) };
}

export function projectName(root: string): string {
  return projectNameAndLook(root).name;
}

// The git repository a folder sits in: the nearest folder at or above it holding .git.
export function repositoryOf(folder: string): string | null {
  let at = folder;
  for (;;) {
    if (existsSync(path.join(at, ".git"))) return at;
    const up = path.dirname(at);
    if (up === at) return null;
    at = up;
  }
}

// Where two projects share a name, each is followed by where it sits in its repository, or by its own folder outside
// one, as the app names its tabs: "eidos.examples · academy".
export function distinctNames(projects: Project[]): Project[] {
  return projects.map((project) => {
    if (projects.filter((other) => other.name === project.name).length < 2) return project;
    const repository = repositoryOf(project.root);
    const place =
      repository && repository !== project.root
        ? path.relative(repository, project.root).split(path.sep).join("/")
        : path.basename(project.root);
    return { ...project, name: `${project.name} · ${place}` };
  });
}

// Every project this machine knows, each once: the registry's first, starred then newest, then the rest by name.
// A project that has moved or been deleted is left out.
export async function knownProjects(
  options: { dataDir?: string; extraFolders?: string[]; includeRecent?: boolean } = {},
): Promise<Project[]> {
  const dataDir = options.dataDir ?? appDataDir();
  const seen = new Set<string>();
  const out: Project[] = [];
  const recent: Array<{ root: string; opened: string; starred?: boolean }> =
    options.includeRecent === false ? [] : (registeredProjects(dataDir) ?? recentProjects(dataDir));
  for (const { root, opened, starred } of recent) {
    const key = path.resolve(root);
    if (seen.has(key) || !isProject(key)) continue;
    seen.add(key);
    out.push({ root: key, ...projectNameAndLook(key), opened, starred: starred === true });
  }
  const found = (
    await Promise.all([
      // the projects folder holds groups and subgroups as folders, so it is searched deeper than a folder named here
      projectsBeneath(projectsFolder(dataDir), 4),
      ...(options.extraFolders ?? []).map((folder) => projectsBeneath(folder, 2)),
    ])
  ).flat();
  const rest: Project[] = [];
  for (const root of found) {
    const key = path.resolve(root);
    if (seen.has(key)) continue;
    seen.add(key);
    rest.push({ root: key, ...projectNameAndLook(key), opened: null, starred: false });
  }
  const named = distinctNames([...out, ...rest]);
  const recentCount = out.length;
  const sortedRest = named.slice(recentCount).sort((a, b) => a.name.localeCompare(b.name));
  return [...named.slice(0, recentCount), ...sortedRest];
}
