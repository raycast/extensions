import type { Location } from "../models/location.js";

function isLocation(value: unknown): value is Location {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    typeof candidate.name === "string" &&
    candidate.name.trim().length > 0 &&
    typeof candidate.path === "string" &&
    candidate.path.trim().length > 0
  );
}

export function validateLocationRecords(value: unknown, subject: string): Location[] {
  if (!Array.isArray(value) || !value.every(isLocation)) {
    throw new Error(`${subject} has an unexpected shape. It was left unchanged.`);
  }
  if (new Set(value.map(({ id }) => id)).size !== value.length) {
    throw new Error(`${subject} contains duplicate identities. It was left unchanged.`);
  }
  return value.map(({ id, name, path }) => ({ id, name, path }));
}

export function parseLocationRecords(text: string, subject: string): Location[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${subject} is not valid JSON. It was left unchanged.`);
  }
  return validateLocationRecords(parsed, subject);
}
