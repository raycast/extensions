import { encodeChannelMessage } from "./encoding";
import type { ChannelMessage, Device, Preset, Step, TransportAction, TransportProfile } from "./model";
import { encodePreset } from "./preset";
import { migrateStore, type Store } from "./storage";

/** The marker that tells an import this JSON is one of our exports, not some other store envelope. */
const FORMAT = "midi-macros";

/** The on-disk export envelope: the store, plus a format marker and a timestamp. */
interface ExportEnvelope extends Store {
  format: typeof FORMAT;
  exportedAt: string;
}

/**
 * Serializes the store to the export JSON. The format marker lets `parseImport` reject unrelated
 * JSON before it trusts the shape, and `exportedAt` is informational (humans reading the file).
 */
export function serializeExport(store: Store): string {
  const envelope: ExportEnvelope = {
    format: FORMAT,
    exportedAt: new Date().toISOString(),
    schemaVersion: store.schemaVersion,
    devices: store.devices,
    presets: store.presets,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Parses untrusted export JSON into a Store, validating in depth. Unlike `parseStore`,
 * which only checks the envelope because the encoder re-validates at send time, an import is the one
 * place every device and step is checked up front: a bad import must be rejected whole rather than
 * saved and discovered later when a preset fires.
 *
 * `existingDevices` are the devices already saved, so a step can reference a device the file does
 * not carry (a partial export merged into a populated store).
 */
export function parseImport(raw: string, existingDevices: Device[] = []): Store {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("File is not valid JSON");
  }

  if (typeof parsed !== "object" || parsed === null || (parsed as Record<string, unknown>).format !== FORMAT) {
    throw new Error(`Not a ${FORMAT} export: missing or wrong "format" marker`);
  }

  // migrateStore gates the schema version and checks the envelope shape (arrays etc.). It returns
  // the raw object (with the export-only `format`/`exportedAt` fields still attached), so narrow to
  // a clean Store here: the saved store must carry only its own keys.
  const migrated = migrateStore(parsed);
  const store: Store = {
    schemaVersion: migrated.schemaVersion,
    devices: migrated.devices,
    presets: migrated.presets,
  };

  store.devices.forEach(validateDevice);

  // A step may reference a device being imported or one already saved, so validate against both.
  const devices = [...existingDevices, ...store.devices];
  store.presets.forEach((preset) => validatePreset(preset, devices));

  return store;
}

const BANK_SELECT_VALUES: readonly Device["bankSelect"][] = ["none", "cc0", "cc32", "both"];
const TRANSPORT_TYPES = ["none", "realtime", "mmc", "custom"] as const;
const TRANSPORT_ACTIONS: readonly TransportAction[] = ["play", "stop", "continue", "record"];
const STEP_TYPES: readonly Step["type"][] = ["message", "transport", "raw", "wait"];

function validateDevice(device: Device, index: number): void {
  const where = `Device ${index + 1}`;
  if (typeof device?.id !== "string" || device.id.length === 0) {
    throw new Error(`${where}: id must be a non-empty string`);
  }
  if (typeof device.name !== "string") {
    throw new Error(`${where}: name must be a string`);
  }
  if (typeof device.port !== "object" || device.port === null || !Number.isInteger(device.port.uniqueId)) {
    throw new Error(`${where}: port.uniqueId must be an integer`);
  }
  if (typeof device.port.displayName !== "string") {
    throw new Error(`${where}: port.displayName must be a string`);
  }
  if (!Number.isInteger(device.channel) || device.channel < 1 || device.channel > 16) {
    throw new Error(`${where}: channel must be 1-16`);
  }
  if (device.programBase !== 0 && device.programBase !== 1) {
    throw new Error(`${where}: programBase must be 0 or 1`);
  }
  if (!BANK_SELECT_VALUES.includes(device.bankSelect)) {
    throw new Error(`${where}: bankSelect must be one of ${BANK_SELECT_VALUES.join(", ")}`);
  }
  validateTransport(device.transport, device, where);
}

function validateTransport(transport: TransportProfile, device: Device, where: string): void {
  if (typeof transport !== "object" || transport === null || !TRANSPORT_TYPES.includes(transport.type)) {
    throw new Error(`${where}: transport.type must be one of ${TRANSPORT_TYPES.join(", ")}`);
  }
  switch (transport.type) {
    case "mmc":
      if (!Number.isInteger(transport.deviceId) || transport.deviceId < 0 || transport.deviceId > 127) {
        throw new Error(`${where}: MMC deviceId must be 0-127`);
      }
      break;
    case "custom":
      for (const action of TRANSPORT_ACTIONS) {
        const message = transport.actions?.[action];
        if (message === undefined) continue;
        // Encoding is the authority on a channel message's validity, so run it through the real encoder.
        encodeChannelMessage(message as ChannelMessage, device);
      }
      break;
  }
}

function validatePreset(preset: Preset, devices: Device[]): void {
  if (typeof preset?.id !== "string" || preset.id.length === 0) {
    throw new Error(`Macro has a missing or invalid id`);
  }
  if (typeof preset.name !== "string") {
    throw new Error(`Macro "${preset.id}": name must be a string`);
  }
  if (!Array.isArray(preset.tags) || !Array.isArray(preset.steps)) {
    throw new Error(`Macro "${preset.name ?? preset.id}": tags and steps must be arrays`);
  }
  if (!preset.tags.every((tag) => typeof tag === "string")) {
    throw new Error(`Macro "${preset.name}": tags must be strings`);
  }
  if (typeof preset.pinned !== "boolean") {
    throw new Error(`Macro "${preset.name}": pinned must be true or false`);
  }
  preset.steps.forEach((step, index) => {
    if (!STEP_TYPES.includes(step?.type)) {
      throw new Error(`Macro "${preset.name}": step ${index + 1} has unknown type "${String(step?.type)}"`);
    }
  });

  // Every non-wait step's deviceId must resolve to a known device, or the preset could never fire.
  for (const step of preset.steps) {
    if (step.type !== "wait" && !devices.some((device) => device.id === step.deviceId)) {
      throw new Error(`Macro "${preset.name}": step references unknown device "${step.deviceId}"`);
    }
  }

  // encodePreset validates every step (values, timing, hex, transport support) all-or-nothing.
  encodePreset(preset, devices, []);
}

export type MergeMode = "merge" | "replace";

export interface MergeCounts {
  devices: number;
  presets: number;
}

export interface MergeResult {
  store: Store;
  counts: MergeCounts;
}

/**
 * Combines an imported store into the current one. `merge` upserts devices and presets by id, so a
 * re-import is idempotent and a renamed entry replaces its old self rather than duplicating. `replace`
 * swaps the whole store. Counts are of the incoming entries that were applied.
 */
export function mergeStores(current: Store, incoming: Store, mode: MergeMode): MergeResult {
  const counts: MergeCounts = { devices: incoming.devices.length, presets: incoming.presets.length };

  if (mode === "replace") {
    return { store: { ...incoming }, counts };
  }

  let devices = current.devices;
  for (const device of incoming.devices) {
    devices = upsertById(devices, device);
  }
  let presets = current.presets;
  for (const preset of incoming.presets) {
    presets = upsertById(presets, preset);
  }
  return { store: { schemaVersion: current.schemaVersion, devices, presets }, counts };
}

/**
 * Parses an export file and combines it with the current store, as the import actions do. A merge
 * keeps the saved devices, so the file's macros may use them; a replace deletes them, so the file
 * must carry every device its macros use.
 */
export function importStore(raw: string, current: Store, mode: MergeMode): MergeResult {
  const incoming = parseImport(raw, mode === "merge" ? current.devices : []);
  return mergeStores(current, incoming, mode);
}

/**
 * Replaces the entry with a matching id, or appends when none matches. Order is preserved on
 * update (replace in place) so a list the user has arranged does not reshuffle on every edit.
 */
export function upsertById<T extends { id: string }>(items: T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id);
  if (index === -1) {
    return [...items, next];
  }
  return items.map((item, i) => (i === index ? next : item));
}
