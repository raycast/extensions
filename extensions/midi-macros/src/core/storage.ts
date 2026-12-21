import type { Device, Preset } from "./model";

/** The current on-disk shape. `schemaVersion` gates future migrations. */
export interface Store {
  schemaVersion: 1;
  devices: Device[];
  presets: Preset[];
}

const CURRENT_SCHEMA_VERSION = 1;

/**
 * Validates untrusted data read back from LocalStorage. The element shapes are only checked
 * shallowly (devices/presets must be arrays): the store envelope is the trust boundary, and element
 * encoding is validated again by the encoder when a step actually runs, so a deep re-validation here
 * would duplicate that without adding safety.
 */
export function parseStore(value: unknown): Store {
  if (!isStore(value)) {
    throw new Error("Unexpected stored data");
  }
  return value;
}

/**
 * Brings raw stored data to the current `Store` shape. Only one version exists today, so this is a
 * version gate rather than a migration registry: an unknown, missing, or future
 * `schemaVersion` is rejected by name so the caller can surface which store it choked on.
 */
export function migrateStore(raw: unknown): Store {
  const version = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>).schemaVersion : undefined;
  if (version !== CURRENT_SCHEMA_VERSION) {
    throw new Error(`Unsupported schemaVersion ${String(version)}; expected ${CURRENT_SCHEMA_VERSION}`);
  }
  return parseStore(raw);
}

function isStore(value: unknown): value is Store {
  if (typeof value !== "object" || value === null) return false;
  const { schemaVersion, devices, presets } = value as Record<string, unknown>;
  return schemaVersion === CURRENT_SCHEMA_VERSION && Array.isArray(devices) && Array.isArray(presets);
}
