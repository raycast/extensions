import { normalizeTags, type ProjectRecord } from "../models/project-record.js";

const UUID_PATTERN = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

// Stored paths are joined to a location root, so reject absolute paths and traversal segments.
function isRelativeProjectPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !value.includes("\0") &&
    (process.platform !== "win32" || (!value.includes("\\") && !/^[a-z]:/iu.test(value))) &&
    value.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  );
}

function isProjectRecord(value: unknown): value is ProjectRecord {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    UUID_PATTERN.test(candidate.id) &&
    isNonEmptyString(candidate.locationId) &&
    isRelativeProjectPath(candidate.relativePath) &&
    isNonEmptyString(candidate.name) &&
    Array.isArray(candidate.tags) &&
    candidate.tags.every((tag: unknown) => typeof tag === "string") &&
    typeof candidate.pinned === "boolean" &&
    typeof candidate.favorite === "boolean" &&
    typeof candidate.updatedAt === "number" &&
    Number.isFinite(candidate.updatedAt)
  );
}

export function parseProjectRecords(text: string, subject: string): ProjectRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${subject} is not valid JSON. It was left unchanged.`);
  }
  return validateProjectRecords(parsed, subject);
}

export function validateProjectRecords(value: unknown, subject: string): ProjectRecord[] {
  if (!Array.isArray(value) || !value.every(isProjectRecord)) {
    throw new Error(`${subject} has an unexpected shape. It was left unchanged.`);
  }
  const ids = new Set(value.map(({ id }) => id.toLowerCase()));
  if (ids.size !== value.length) {
    throw new Error(`${subject} contains duplicate identities. It was left unchanged.`);
  }

  return value.map(({ id, locationId, relativePath, name, tags, pinned, favorite, updatedAt }) => ({
    id,
    locationId,
    relativePath,
    name,
    tags: normalizeTags(tags),
    pinned,
    favorite,
    updatedAt,
  }));
}
