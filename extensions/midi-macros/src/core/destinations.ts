export interface Destination {
  /** CoreMIDI unique ID: signed, can be negative. */
  uniqueId: number;
  displayName: string;
  isOnline: boolean;
}

/** Checks the untyped value returned by Swift before the rest of the extension relies on it. */
export function parseDestinations(value: unknown): Destination[] {
  if (!Array.isArray(value) || !value.every(isDestination)) {
    throw new Error("Unexpected destination list from Swift");
  }
  return value;
}

function isDestination(value: unknown): value is Destination {
  if (typeof value !== "object" || value === null) return false;
  const { uniqueId, displayName, isOnline } = value as Record<string, unknown>;
  return Number.isInteger(uniqueId) && typeof displayName === "string" && typeof isOnline === "boolean";
}
