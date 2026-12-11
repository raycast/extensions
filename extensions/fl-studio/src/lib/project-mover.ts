import { constants } from "node:fs";
import { copyFile, cp, link, lstat, mkdir, realpath, rename, rm, rmdir, unlink } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Location } from "../models/location.js";
import { getPathHealth, isSubpath, normalizePathForCompare, pathsEqual } from "./paths.js";
import { relativeProjectPath, type ProjectRecordMove } from "./project-records.js";
import { DEFAULT_PROJECT_SCAN_DEPTH, scanLocationProjects, type DiscoveredProject } from "./project-scanner.js";

export type TrashPath = (path: string) => Promise<void>;

type MoveFsDeps = {
  trash: TrashPath;
  platform?: NodeJS.Platform;
  rename?: typeof rename;
  link?: typeof link;
  unlink?: typeof unlink;
  copyFile?: typeof copyFile;
  mkdir?: typeof mkdir;
  rmdir?: typeof rmdir;
  cp?: typeof cp;
  rm?: typeof rm;
};

export type MoveProjectResult = {
  sourcePath: string;
  destinationPath: string;
  recordMove: ProjectRecordMove;
};

export type MoveLocationProjectsResult = {
  moved: Array<{ project: DiscoveredProject; result: MoveProjectResult }>;
  failed: Array<{ project: DiscoveredProject; error: Error }>;
};

const activeDestinations = new Set<string>();

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return undefined;
}

function isExistsError(error: unknown): boolean {
  const code = errorCode(error);
  return code === "EEXIST" || code === "ERR_FS_CP_EEXIST" || code === "ENOTEMPTY";
}

function alreadyExistsError(entryName: string, destinationName: string): Error {
  return new Error(`"${entryName}" already exists in ${destinationName}.`);
}

async function moveFileEntry(
  sourcePath: string,
  destinationPath: string,
  entryName: string,
  destinationName: string,
  deps: MoveFsDeps,
) {
  const fsLink = deps.link ?? link;
  const fsUnlink = deps.unlink ?? unlink;
  const fsCopyFile = deps.copyFile ?? copyFile;
  const fsRm = deps.rm ?? rm;

  // Hard-linking refuses to replace an existing file atomically on macOS, Linux, and Windows.
  let needsCopyFallback = false;
  try {
    await fsLink(sourcePath, destinationPath);
  } catch (error) {
    if (isExistsError(error)) throw alreadyExistsError(entryName, destinationName);
    const code = errorCode(error);
    if (code === "EXDEV" || code === "EPERM" || code === "ENOTSUP" || code === "EACCES" || code === "EINVAL") {
      needsCopyFallback = true;
    } else {
      throw error;
    }
  }

  if (!needsCopyFallback) {
    try {
      // Both paths point to the same inode; remove only the old directory link.
      await fsUnlink(sourcePath);
      return;
    } catch (error) {
      await fsUnlink(destinationPath).catch(() => undefined);
      throw error;
    }
  }

  // Exclusive copy atomically fails with EEXIST if another move created the destination concurrently.
  try {
    await fsCopyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL);
  } catch (error) {
    if (isExistsError(error)) throw alreadyExistsError(entryName, destinationName);
    await fsRm(destinationPath, { force: true }).catch(() => undefined);
    throw error;
  }

  try {
    await deps.trash(sourcePath);
  } catch {
    const sourceStillExists = await lstat(sourcePath)
      .then(() => true)
      .catch(() => false);
    if (sourceStillExists) {
      await fsRm(destinationPath, { force: true }).catch(() => undefined);
      throw new Error(`Could not finish moving "${entryName}" because the original could not be moved to Trash.`);
    }
    throw new Error(
      `Copied "${entryName}" to ${destinationName}, but could not move the original to Trash. Review both files before deleting the original.`,
    );
  }
}

async function moveDirectoryEntry(
  sourcePath: string,
  destinationPath: string,
  entryName: string,
  destinationName: string,
  deps: MoveFsDeps,
) {
  const platform = deps.platform ?? process.platform;
  const fsRename = deps.rename ?? rename;
  const fsMkdir = deps.mkdir ?? mkdir;
  const fsRmdir = deps.rmdir ?? rmdir;
  const fsCp = deps.cp ?? cp;
  const fsRm = deps.rm ?? rm;

  let needsCrossDeviceCopy = false;
  if (platform === "win32") {
    try {
      await fsRename(sourcePath, destinationPath);
      return;
    } catch (error) {
      if (isExistsError(error)) throw alreadyExistsError(entryName, destinationName);
      if (errorCode(error) === "EXDEV") {
        needsCrossDeviceCopy = true;
      } else {
        throw error;
      }
    }
  } else {
    // Atomically reserve the destination on POSIX so rename can never replace a pre-existing directory.
    try {
      await fsMkdir(destinationPath);
    } catch (error) {
      if (isExistsError(error)) throw alreadyExistsError(entryName, destinationName);
      throw error;
    }

    try {
      await fsRename(sourcePath, destinationPath);
      return;
    } catch (error) {
      await fsRmdir(destinationPath).catch(() => undefined);
      if (errorCode(error) === "EXDEV") {
        needsCrossDeviceCopy = true;
      } else {
        throw error;
      }
    }
  }

  if (!needsCrossDeviceCopy) return;

  try {
    await fsCp(sourcePath, destinationPath, {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    });
  } catch (error) {
    if (isExistsError(error)) throw alreadyExistsError(entryName, destinationName);
    await fsRm(destinationPath, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }

  try {
    await deps.trash(sourcePath);
  } catch {
    throw new Error(
      `Copied "${entryName}" to ${destinationName}, but could not move the original to Trash. Review both folders before deleting the original.`,
    );
  }
}

export async function moveProject(
  project: Pick<DiscoveredProject, "name" | "kind" | "path" | "locationId">,
  sourceLocation: Location,
  destinationLocation: Location,
  deps: MoveFsDeps,
): Promise<MoveProjectResult> {
  const platform = deps.platform ?? process.platform;
  if (
    sourceLocation.id === destinationLocation.id ||
    pathsEqual(sourceLocation.path, destinationLocation.path, platform)
  ) {
    throw new Error("Choose a different destination location.");
  }

  const destinationHealth = await getPathHealth(destinationLocation.path);
  if (destinationHealth.status !== "available") {
    throw new Error(destinationHealth.message);
  }

  let sourceInfo;
  try {
    sourceInfo = await lstat(project.path);
  } catch {
    throw new Error(`"${project.name}" is no longer available to move.`);
  }
  if ((project.kind === "folder" && !sourceInfo.isDirectory()) || (project.kind === "file" && !sourceInfo.isFile())) {
    throw new Error(`"${project.name}" is no longer available to move.`);
  }

  const [canonicalSource, canonicalDestinationRoot] = await Promise.all([
    realpath(project.path).catch(() => project.path),
    realpath(destinationLocation.path).catch(() => destinationLocation.path),
  ]);
  if (
    project.kind === "folder" &&
    (pathsEqual(canonicalSource, canonicalDestinationRoot, platform) ||
      isSubpath(canonicalSource, canonicalDestinationRoot, platform))
  ) {
    throw new Error("Cannot move a project folder into itself.");
  }

  const entryName = basename(project.path);
  const destinationPath = join(destinationLocation.path, entryName);
  if (
    pathsEqual(project.path, destinationPath, platform) ||
    pathsEqual(canonicalSource, join(canonicalDestinationRoot, entryName), platform)
  ) {
    throw new Error(`"${project.name}" is already in ${destinationLocation.name}.`);
  }

  const reservationKey = normalizePathForCompare(join(canonicalDestinationRoot, entryName), platform);
  if (activeDestinations.has(reservationKey)) {
    throw new Error(`"${entryName}" is already being moved to ${destinationLocation.name}.`);
  }
  activeDestinations.add(reservationKey);

  try {
    if (project.kind === "folder") {
      await moveDirectoryEntry(project.path, destinationPath, entryName, destinationLocation.name, deps);
    } else {
      await moveFileEntry(project.path, destinationPath, entryName, destinationLocation.name, deps);
    }
  } finally {
    activeDestinations.delete(reservationKey);
  }

  return {
    sourcePath: project.path,
    destinationPath,
    recordMove: {
      fromLocationId: sourceLocation.id,
      fromRelativePath: relativeProjectPath(sourceLocation.path, project.path, platform),
      toLocationId: destinationLocation.id,
      toRelativePath: relativeProjectPath(destinationLocation.path, destinationPath, platform),
      projectName: project.name,
    },
  };
}

export async function moveLocationProjects(
  sourceLocation: Location,
  destinationLocation: Location,
  {
    primaryLocationId,
    maxDepth = DEFAULT_PROJECT_SCAN_DEPTH,
    deps,
  }: { primaryLocationId: string; maxDepth?: number; deps: MoveFsDeps },
): Promise<MoveLocationProjectsResult> {
  const platform = deps.platform ?? process.platform;
  if (
    sourceLocation.id === destinationLocation.id ||
    pathsEqual(sourceLocation.path, destinationLocation.path, platform)
  ) {
    throw new Error("Choose a different destination location.");
  }

  const destinationHealth = await getPathHealth(destinationLocation.path);
  if (destinationHealth.status !== "available") {
    throw new Error(destinationHealth.message);
  }

  const scan = await scanLocationProjects(sourceLocation, {
    isPrimary: sourceLocation.id === primaryLocationId,
    maxDepth,
  });
  if (scan.health.status !== "available") {
    throw new Error(scan.health.message);
  }

  const moved: MoveLocationProjectsResult["moved"] = [];
  const failed: MoveLocationProjectsResult["failed"] = [];
  for (const project of scan.projects) {
    try {
      const result = await moveProject(project, sourceLocation, destinationLocation, deps);
      moved.push({ project, result });
    } catch (error) {
      failed.push({
        project,
        error: error instanceof Error ? error : new Error(`Could not move "${project.name}".`),
      });
    }
  }
  return { moved, failed };
}
