import { readdir, realpath, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { Location } from "../models/location.js";
import { getPathHealth, normalizePathForCompare, type PathHealth } from "./paths.js";
import { AUDIO_FILE_EXTENSIONS, GLOBAL_IGNORED_FOLDERS, PROJECT_DATA_IGNORED_FOLDERS } from "./project-scanner.js";

export const AUDIO_SCAN_DEPTH = 6;
export const AUDIO_SCAN_CAP = 5000;
const GLOBAL_AUDIO_IGNORED_FOLDERS = new Set(GLOBAL_IGNORED_FOLDERS.map((name) => name.toLowerCase()));
// Built-in FL Studio Project Data Folder asset and housekeeping subfolders are skipped inside project
// folders so Browse Audio surfaces project bounces and custom subfolders rather than raw stems/takes:
// https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/songsettings_settings.htm
const PROJECT_AUDIO_IGNORED_FOLDERS = new Set([
  ...GLOBAL_AUDIO_IGNORED_FOLDERS,
  ...PROJECT_DATA_IGNORED_FOLDERS.map((name) => name.toLowerCase()),
]);
const PROJECT_AUDIO_IGNORED_WITHOUT_RENDERS = new Set([...PROJECT_AUDIO_IGNORED_FOLDERS, "renders"]);

export type AudioFile = {
  id: string;
  name: string;
  path: string;
  extension: string;
  size: number;
  modifiedAt: number;
  locationId: string;
  locationName: string;
  projectName?: string;
  projectFolder?: string;
  projectIsRoot?: boolean;
};

export type LocationAudioScan = { location: Location; health: PathHealth; files: AudioFile[]; truncated: boolean };

type AudioScanOptions = {
  isPrimary?: boolean;
  isProjectScope?: boolean;
  maxDepth?: number;
  cap?: number;
  scanRenders?: boolean;
};
type Directory = { path: string; canonicalPath: string; depth: number; projectFolder?: string };

export async function scanLocationAudio(
  location: Location,
  {
    isPrimary = false,
    isProjectScope = false,
    maxDepth = AUDIO_SCAN_DEPTH,
    cap = AUDIO_SCAN_CAP,
    scanRenders = true,
  }: AudioScanOptions = {},
): Promise<LocationAudioScan> {
  const health = await getPathHealth(location.path);
  const files: AudioFile[] = [];
  if (health.status !== "available") return { location, health, files, truncated: false };

  const canonicalRoot = await realpath(location.path).catch(() => location.path);
  const queue: Directory[] = [
    {
      path: location.path,
      canonicalPath: canonicalRoot,
      depth: 0,
      ...(isProjectScope ? { projectFolder: location.path } : {}),
    },
  ];

  // Carry the outermost FLP project folder down the breadth-first walk so custom nested subfolders stay grouped.
  for (const directory of queue) {
    const entries = await readdir(directory.path, { withFileTypes: true }).catch(() => undefined);
    if (!entries) {
      if (directory.depth !== 0) continue;
      const currentHealth = await getPathHealth(location.path);
      return {
        location,
        health:
          currentHealth.status === "available"
            ? { status: "inaccessible", message: "Could not finish scanning this folder." }
            : currentHealth,
        files,
        truncated: false,
      };
    }

    const hasProject = entries.some((entry) => entry.isFile() && extname(entry.name).toLowerCase() === ".flp");
    const fileProjectFolder = directory.projectFolder ?? (hasProject ? directory.path : undefined);
    const projectIsRoot = directory.depth === 0 && !isProjectScope && fileProjectFolder !== undefined;
    // A loose FLP at a location root does not make sibling project folders below it part of the root project.
    const childProjectFolder = directory.depth === 0 && !isProjectScope ? undefined : fileProjectFolder;
    const ignored =
      isPrimary || fileProjectFolder !== undefined
        ? scanRenders
          ? PROJECT_AUDIO_IGNORED_FOLDERS
          : PROJECT_AUDIO_IGNORED_WITHOUT_RENDERS
        : GLOBAL_AUDIO_IGNORED_FOLDERS;
    for (const entry of entries) {
      if (entry.isDirectory() && directory.depth < maxDepth && !ignored.has(entry.name.toLowerCase())) {
        queue.push({
          path: join(directory.path, entry.name),
          canonicalPath: join(directory.canonicalPath, entry.name),
          depth: directory.depth + 1,
          projectFolder: childProjectFolder,
        });
      }
      if (!entry.isFile()) continue;
      const extension = extname(entry.name).toLowerCase();
      if (!AUDIO_FILE_EXTENSIONS.has(extension)) continue;

      const path = join(directory.path, entry.name);
      const info = await stat(path).catch(() => undefined);
      if (!info?.isFile()) continue;
      if (files.length >= cap) return { location, health, files, truncated: true };
      files.push({
        id: normalizePathForCompare(join(directory.canonicalPath, entry.name)),
        name: entry.name,
        path,
        extension,
        size: info.size,
        modifiedAt: info.mtimeMs,
        locationId: location.id,
        locationName: location.name,
        ...(fileProjectFolder
          ? {
              projectName: basename(fileProjectFolder),
              projectFolder: fileProjectFolder,
              ...(projectIsRoot ? { projectIsRoot: true } : {}),
            }
          : {}),
      });
    }
  }
  return { location, health, files, truncated: false };
}

export async function scanAllLocationsAudio(
  locations: Location[],
  primaryLocationId: string,
  { scanRenders = true, isProjectScope = false }: { scanRenders?: boolean; isProjectScope?: boolean } = {},
): Promise<LocationAudioScan[]> {
  const ordered = locations.toSorted((a, b) => Number(b.id === primaryLocationId) - Number(a.id === primaryLocationId));
  const seenRoots = new Set<string>();
  const uniqueLocations = ordered.filter(({ path }) => {
    const id = normalizePathForCompare(path);
    if (seenRoots.has(id)) return false;
    seenRoots.add(id);
    return true;
  });
  const scans = await Promise.all(
    uniqueLocations.map((location) =>
      scanLocationAudio(location, {
        isPrimary: location.id === primaryLocationId,
        isProjectScope,
        scanRenders,
      }),
    ),
  );

  const seenFiles = new Set<string>();
  return scans.map((scan) => ({
    ...scan,
    files: scan.files.filter(({ id }) => {
      if (seenFiles.has(id)) return false;
      seenFiles.add(id);
      return true;
    }),
  }));
}
