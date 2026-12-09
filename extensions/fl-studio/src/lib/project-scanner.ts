import type { Dirent } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { Location } from "../models/location.js";
import { getPathHealth, normalizePathForCompare, type PathHealth } from "./paths.js";

export const DEFAULT_PROJECT_SCAN_DEPTH = 3;
export const GLOBAL_IGNORED_FOLDERS = [".git", "node_modules"] as const;
export const PRIMARY_PROJECT_IGNORED_FOLDERS = [
  "Backup",
  "Backups",
  "Templates",
  "Project bones",
  "Sliced audio",
  "Recorded",
] as const;
// Built-in FL Studio Project Data Folder asset and housekeeping subfolders:
// https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/songsettings_settings.htm
export const PROJECT_DATA_IGNORED_FOLDERS = [...PRIMARY_PROJECT_IGNORED_FOLDERS, "Samples", "Audio"] as const;
const PROJECT_SUBFOLDER_IGNORED = new Set(
  [...GLOBAL_IGNORED_FOLDERS, ...PROJECT_DATA_IGNORED_FOLDERS].map((name) => name.toLowerCase()),
);
export const AUDIO_FILE_EXTENSIONS = new Set([
  ".wav",
  ".mp3",
  ".flac",
  ".ogg",
  ".oga",
  ".opus",
  ".aif",
  ".aiff",
  ".aifc",
  ".m4a",
  ".aac",
  ".wma",
]);

export type FlpFileEntry = { name: string; path: string; modifiedAt: number; relativeDir?: string };
export type AudioFileEntry = { name: string; path: string; modifiedAt: number };

export type DiscoveredProject = {
  id: string;
  name: string;
  kind: "folder" | "file";
  path: string;
  locationId: string;
  locationName: string;
  files: FlpFileEntry[];
  latestFile: FlpFileEntry;
  audioFiles: AudioFileEntry[];
  modifiedAt: number;
};

export type LocationProjectScan = {
  location: Location;
  health: PathHealth;
  projects: DiscoveredProject[];
  incomplete?: boolean;
};

type ProjectFolder = Pick<DiscoveredProject, "name" | "path" | "files" | "latestFile" | "audioFiles">;

function isFlp(name: string) {
  return name.toLowerCase().endsWith(".flp");
}

function isAudio(name: string) {
  return AUDIO_FILE_EXTENSIONS.has(extname(name).toLowerCase());
}

async function readFileEntries(directory: string, entries: Dirent[], matches: (name: string) => boolean) {
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && matches(entry.name))
      .map(async ({ name }) => {
        const path = join(directory, name);
        try {
          const info = await stat(path);
          return info.isFile() ? { name, path, modifiedAt: info.mtimeMs } : undefined;
        } catch (error) {
          if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
            return undefined;
          }
          throw error;
        }
      }),
  );
  return files.filter((file) => file !== undefined);
}

function sortFlpFiles(files: FlpFileEntry[]) {
  return files.sort(
    (a, b) =>
      b.modifiedAt - a.modifiedAt ||
      (a.relativeDir ?? "").localeCompare(b.relativeDir ?? "", "en") ||
      a.name.localeCompare(b.name, "en"),
  );
}

async function collectNestedFlpFiles(
  projectDirectory: string,
  rootEntries: Dirent[],
  maxSubDepth: number,
): Promise<{ files: FlpFileEntry[]; incomplete: boolean }> {
  const files: FlpFileEntry[] = [];
  let incomplete = false;

  async function walk(directory: string, entries: Dirent[], relativeDir: string, depth: number) {
    if (depth > maxSubDepth) return;
    for (const entry of entries) {
      if (!entry.isDirectory() || PROJECT_SUBFOLDER_IGNORED.has(entry.name.toLowerCase())) continue;
      const nextDir = join(directory, entry.name);
      const nextRelative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
      try {
        const children = await readdir(nextDir, { withFileTypes: true });
        const found = await readFileEntries(nextDir, children, isFlp);
        for (const file of found) {
          files.push({ ...file, relativeDir: nextRelative });
        }
        await walk(nextDir, children, nextRelative, depth + 1);
      } catch {
        incomplete = true;
      }
    }
  }

  await walk(projectDirectory, rootEntries, "", 1);
  return { files, incomplete };
}

export async function listFlpFiles(directory: string) {
  return readFileEntries(directory, await readdir(directory, { withFileTypes: true }), isFlp);
}

export async function listProjectFlpFiles(directory: string, maxSubDepth = DEFAULT_PROJECT_SCAN_DEPTH) {
  const rootEntries = await readdir(directory, { withFileTypes: true });
  const [rootFiles, nested] = await Promise.all([
    readFileEntries(directory, rootEntries, isFlp),
    collectNestedFlpFiles(directory, rootEntries, maxSubDepth),
  ]);
  return sortFlpFiles([...rootFiles, ...nested.files]);
}

export async function listAudioFiles(directory: string) {
  return readFileEntries(directory, await readdir(directory, { withFileTypes: true }), isAudio);
}

export async function discoverProjectFiles(
  directory: string,
  maxDepth: number,
  ignoredFolders: readonly string[],
  includeRootAudio = false,
) {
  const ignored = new Set(ignoredFolders.map((name) => name.toLowerCase()));
  const rootEntries = await readdir(directory, { withFileTypes: true });
  const folders: ProjectFolder[] = [];
  let incomplete = false;

  async function walk(parent: string, entries: Dirent[], depth: number) {
    if (depth > maxDepth) return;
    for (const entry of entries) {
      if (!entry.isDirectory() || ignored.has(entry.name.toLowerCase())) continue;

      const path = join(parent, entry.name);
      try {
        const children = await readdir(path, { withFileTypes: true });
        const rootFiles = await readFileEntries(path, children, isFlp);
        if (rootFiles.length > 0) {
          const [nested, audioFiles] = await Promise.all([
            collectNestedFlpFiles(path, children, maxDepth),
            // Audio metadata is ancillary. A failed audio scan should still expose the project.
            readFileEntries(path, children, isAudio).catch(() => []),
          ]);
          if (nested.incomplete) incomplete = true;
          const files = sortFlpFiles([...rootFiles, ...nested.files]);
          const [latestFile] = files;
          folders.push({ name: entry.name, path, files, latestFile, audioFiles });
        } else {
          await walk(path, children, depth + 1);
        }
      } catch {
        // A directory can become unavailable during traversal. Continue with its siblings.
        incomplete = true;
      }
    }
  }

  const [looseFiles, rootAudioFiles] = await Promise.all([
    readFileEntries(directory, rootEntries, isFlp),
    includeRootAudio ? readFileEntries(directory, rootEntries, isAudio) : [],
    walk(directory, rootEntries, 1),
  ]);
  return { looseFiles, rootAudioFiles, folders, incomplete };
}

export async function scanLocationProjects(
  location: Location,
  { isPrimary = false, maxDepth = DEFAULT_PROJECT_SCAN_DEPTH }: { isPrimary?: boolean; maxDepth?: number } = {},
): Promise<LocationProjectScan> {
  const health = await getPathHealth(location.path);
  if (health.status !== "available") return { location, health, projects: [] };

  const ignored = isPrimary ? [...GLOBAL_IGNORED_FOLDERS, ...PRIMARY_PROJECT_IGNORED_FOLDERS] : GLOBAL_IGNORED_FOLDERS;
  try {
    const { looseFiles, folders, incomplete } = await discoverProjectFiles(location.path, maxDepth, ignored);
    const entries = [
      ...looseFiles.map((file) => ({
        kind: "file" as const,
        name: basename(file.name, extname(file.name)),
        path: file.path,
        files: [file],
        latestFile: file,
        audioFiles: [],
      })),
      ...folders.map((folder) => ({ ...folder, kind: "folder" as const })),
    ];
    const projects = entries.map((entry) => ({
      ...entry,
      id: normalizePathForCompare(entry.path),
      locationId: location.id,
      locationName: location.name,
      modifiedAt: entry.latestFile.modifiedAt,
    }));
    return incomplete ? { location, health, projects, incomplete: true } : { location, health, projects };
  } catch {
    const currentHealth = await getPathHealth(location.path);
    return {
      location,
      health:
        currentHealth.status === "available"
          ? { status: "inaccessible", message: "Could not finish scanning this folder." }
          : currentHealth,
      projects: [],
    };
  }
}

export async function scanAllLocationsProjects(
  locations: Location[],
  primaryLocationId: string,
  maxDepth = DEFAULT_PROJECT_SCAN_DEPTH,
): Promise<LocationProjectScan[]> {
  const ordered = locations.toSorted((a, b) => Number(b.id === primaryLocationId) - Number(a.id === primaryLocationId));
  const scansByPath = new Map<string, Promise<LocationProjectScan>>();
  const scans = await Promise.all(
    ordered.map(async (location) => {
      const path = normalizePathForCompare(location.path);
      const existing = scansByPath.get(path);
      if (existing) {
        const { health } = await existing;
        return { location, health, projects: [] };
      }

      const scan = scanLocationProjects(location, { isPrimary: location.id === primaryLocationId, maxDepth });
      scansByPath.set(path, scan);
      return scan;
    }),
  );

  const seenPaths = new Set<string>();
  return scans.map((scan) => ({
    ...scan,
    projects: scan.projects.flatMap((project) => {
      if (seenPaths.has(project.id)) return [];

      // A registered project folder's loose versions can also appear in a parent's grouped project.
      const files = project.files.filter((file) => !seenPaths.has(normalizePathForCompare(file.path)));
      const [latestFile] = files;
      if (!latestFile) return [];

      seenPaths.add(project.id);
      files.forEach(({ path }) => seenPaths.add(normalizePathForCompare(path)));
      return [{ ...project, files, latestFile, modifiedAt: latestFile.modifiedAt }];
    }),
  }));
}
