import { randomUUID } from "node:crypto";
import { posix, win32 } from "node:path";
import {
  isEmptyRecord,
  normalizeTags,
  type ProjectRecord,
  type ProjectRecordValues,
} from "../models/project-record.js";
import type { DiscoveredProject, LocationProjectScan } from "./project-scanner.js";

export function projectRecordKey(locationId: string, relativePath: string, platform = process.platform): string {
  const key = `${locationId}\0${relativePath}`;
  if (platform === "win32") return key.toLowerCase();
  if (platform === "darwin") return key.normalize("NFC").toLowerCase();
  return key;
}

export function relativeProjectPath(locationPath: string, projectPath: string, platform = process.platform): string {
  const path = platform === "win32" ? win32 : posix;
  return path.relative(locationPath, projectPath).split(path.sep).join("/");
}

export type RecordMatch = {
  byProjectId: Map<string, ProjectRecord>;
  relinked: ProjectRecord[];
};

// A repeated name stays ambiguous regardless of how many times it occurs.
function uniqueByName<T>(items: Iterable<T>, getName: (item: T) => string) {
  const byName = new Map<string, T | null>();
  for (const item of items) {
    const name = getName(item).normalize("NFC").toLowerCase();
    byName.set(name, byName.has(name) ? null : item);
  }
  return byName;
}

export function matchProjectRecords(
  records: readonly ProjectRecord[],
  scans: readonly LocationProjectScan[],
  { platform = process.platform }: { platform?: NodeJS.Platform } = {},
): RecordMatch {
  const byProjectId = new Map<string, ProjectRecord>();
  const relinked: ProjectRecord[] = [];
  if (records.length === 0) return { byProjectId, relinked };

  const projectsByKey = new Map<string, { project: DiscoveredProject; relativePath: string }>();
  for (const { location, projects } of scans) {
    for (const project of projects) {
      const relativePath = relativeProjectPath(location.path, project.path, platform);
      projectsByKey.set(projectRecordKey(project.locationId, relativePath, platform), { project, relativePath });
    }
  }

  const scannedLocationIds = new Set(scans.map(({ location }) => location.id));
  const unmatched: ProjectRecord[] = [];
  for (const record of records) {
    const match = projectsByKey.get(projectRecordKey(record.locationId, record.relativePath, platform));
    if (!match) {
      if (scannedLocationIds.has(record.locationId)) unmatched.push(record);
    } else if (!byProjectId.has(match.project.id)) {
      byProjectId.set(match.project.id, record);
    }
  }

  if (unmatched.length === 0 || scans.some(({ health, incomplete }) => health.status !== "available" || incomplete)) {
    return { byProjectId, relinked };
  }

  const recordsByName = uniqueByName(unmatched, ({ name }) => name);
  const projectsByName = uniqueByName(
    [...projectsByKey.values()].filter(({ project }) => !byProjectId.has(project.id)),
    ({ project }) => project.name,
  );
  for (const [name, record] of recordsByName) {
    const match = projectsByName.get(name);
    if (!record || !match) continue;

    const { project, relativePath } = match;
    const updated = { ...record, locationId: project.locationId, relativePath, name: project.name };
    byProjectId.set(project.id, updated);
    relinked.push(updated);
  }
  return { byProjectId, relinked };
}

export function upsertProjectRecord(
  records: readonly ProjectRecord[],
  project: Pick<DiscoveredProject, "id" | "name" | "path" | "locationId">,
  locationPath: string,
  values: ProjectRecordValues,
  existing?: ProjectRecord,
  now = Date.now(),
): ProjectRecord[] {
  const relativePath = relativeProjectPath(locationPath, project.path);
  const key = projectRecordKey(project.locationId, relativePath);
  const stored =
    (existing && records.find(({ id }) => id === existing.id)) ??
    records.find((record) => projectRecordKey(record.locationId, record.relativePath) === key);
  const normalized = {
    tags: normalizeTags(values.tags),
    pinned: values.pinned,
    favorite: values.favorite,
  };
  if (isEmptyRecord(normalized)) return records.filter((record) => record !== stored);

  const next: ProjectRecord = {
    ...normalized,
    id: stored?.id ?? randomUUID(),
    locationId: project.locationId,
    relativePath,
    name: project.name,
    updatedAt: now,
  };
  return stored ? records.map((record) => (record === stored ? next : record)) : [...records, next];
}

export type ProjectRecordMove = {
  fromLocationId: string;
  fromRelativePath: string;
  toLocationId: string;
  toRelativePath: string;
  projectName: string;
};

export function moveProjectRecords(
  records: readonly ProjectRecord[],
  moves: readonly ProjectRecordMove[],
  now = Date.now(),
  platform = process.platform,
): ProjectRecord[] {
  if (moves.length === 0 || records.length === 0) return [...records];
  const moveBySourceKey = new Map(
    moves.map((move) => [projectRecordKey(move.fromLocationId, move.fromRelativePath, platform), move]),
  );
  const destinationKeys = new Set(
    moves.map((move) => projectRecordKey(move.toLocationId, move.toRelativePath, platform)),
  );
  let changed = false;
  const next: ProjectRecord[] = [];
  for (const record of records) {
    const key = projectRecordKey(record.locationId, record.relativePath, platform);
    const move = moveBySourceKey.get(key);
    if (move) {
      changed = true;
      next.push({
        ...record,
        locationId: move.toLocationId,
        relativePath: move.toRelativePath,
        name: move.projectName,
        updatedAt: now,
      });
      continue;
    }
    if (destinationKeys.has(key)) {
      changed = true;
      continue;
    }
    next.push(record);
  }
  return changed ? next : [...records];
}

export function removeProjectRecordsForLocation(
  records: readonly ProjectRecord[],
  locationId: string,
): ProjectRecord[] {
  const next = records.filter((record) => record.locationId !== locationId);
  return next.length === records.length ? [...records] : next;
}

export function removeTagFromRecords(
  records: readonly ProjectRecord[],
  tag: string,
  now = Date.now(),
): ProjectRecord[] {
  return records.flatMap((record) => {
    if (!record.tags.includes(tag)) return [record];
    const tags = record.tags.filter((item) => item !== tag);
    if (isEmptyRecord({ tags, pinned: record.pinned, favorite: record.favorite })) return [];
    return [{ ...record, tags, updatedAt: now }];
  });
}
