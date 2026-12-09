import { cp, lstat, realpath, rename, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Location } from "../models/location.js";
import { getPathHealth, isSubpath, pathsEqual } from "./paths.js";
import { relativeProjectPath, type ProjectRecordMove } from "./project-records.js";
import { DEFAULT_PROJECT_SCAN_DEPTH, scanLocationProjects, type DiscoveredProject } from "./project-scanner.js";

type MoveFsDeps = {
  rename?: typeof rename;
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

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return undefined;
}

async function moveEntry(sourcePath: string, destinationPath: string, isDirectory: boolean, deps: MoveFsDeps) {
  const fsRename = deps.rename ?? rename;
  const fsCp = deps.cp ?? cp;
  const fsRm = deps.rm ?? rm;

  try {
    await fsRename(sourcePath, destinationPath);
    return;
  } catch (error) {
    if (errorCode(error) !== "EXDEV") throw error;
  }

  // Cross-device moves fall back to copy + remove, rolling back partial copies on failure.
  try {
    await fsCp(sourcePath, destinationPath, {
      recursive: isDirectory,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
    });
  } catch (error) {
    const code = errorCode(error);
    if (code !== "EEXIST" && code !== "ERR_FS_CP_EEXIST") {
      await fsRm(destinationPath, { recursive: true, force: true }).catch(() => undefined);
    }
    throw error;
  }

  try {
    await fsRm(sourcePath, { recursive: isDirectory, force: true });
  } catch {
    if (!isDirectory) {
      const sourceStillExists = await lstat(sourcePath)
        .then(() => true)
        .catch(() => false);
      if (sourceStillExists) {
        await fsRm(destinationPath, { force: true }).catch(() => undefined);
        throw new Error(`Could not finish moving "${basename(sourcePath)}" because the original could not be removed.`);
      }
    }
    throw new Error(
      `Copied "${basename(sourcePath)}" to the destination, but could not remove the original. Review both folders before deleting the original.`,
    );
  }
}

export async function moveProject(
  project: Pick<DiscoveredProject, "name" | "kind" | "path" | "locationId">,
  sourceLocation: Location,
  destinationLocation: Location,
  deps: MoveFsDeps = {},
): Promise<MoveProjectResult> {
  if (sourceLocation.id === destinationLocation.id || pathsEqual(sourceLocation.path, destinationLocation.path)) {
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
    (pathsEqual(canonicalSource, canonicalDestinationRoot) || isSubpath(canonicalSource, canonicalDestinationRoot))
  ) {
    throw new Error("Cannot move a project folder into itself.");
  }

  const entryName = basename(project.path);
  const destinationPath = join(destinationLocation.path, entryName);
  if (
    pathsEqual(project.path, destinationPath) ||
    pathsEqual(canonicalSource, join(canonicalDestinationRoot, entryName))
  ) {
    throw new Error(`"${project.name}" is already in ${destinationLocation.name}.`);
  }

  const existingDestination = await lstat(destinationPath).then(
    () => true,
    (error: unknown) => {
      if (errorCode(error) === "ENOENT") return false;
      throw error;
    },
  );
  if (existingDestination) {
    throw new Error(`"${entryName}" already exists in ${destinationLocation.name}.`);
  }

  await moveEntry(project.path, destinationPath, project.kind === "folder", deps);

  return {
    sourcePath: project.path,
    destinationPath,
    recordMove: {
      fromLocationId: sourceLocation.id,
      fromRelativePath: relativeProjectPath(sourceLocation.path, project.path),
      toLocationId: destinationLocation.id,
      toRelativePath: relativeProjectPath(destinationLocation.path, destinationPath),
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
    deps = {},
  }: { primaryLocationId: string; maxDepth?: number; deps?: MoveFsDeps },
): Promise<MoveLocationProjectsResult> {
  if (sourceLocation.id === destinationLocation.id || pathsEqual(sourceLocation.path, destinationLocation.path)) {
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
