import { encodeChannelMessage, encodeTransport, parseHex } from "./encoding";
import { describe } from "./errors";
import type { ChannelMessage, Device, Preset, Step, TransportAction, TransportProfile } from "./model";
import { macroLengthError, stepError } from "./preset";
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
 * The export file name for a given moment, in local time so it matches the clock the user sees.
 * Seconds make a clash unlikely; `attempt` 2, 3, ... adds a suffix for when one still happens, so
 * the caller can retry with an exclusive write and never overwrite an earlier backup.
 */
export function exportFileName(date: Date, attempt: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${FORMAT}-${day}-${time}${attempt > 1 ? `-${attempt}` : ""}.json`;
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
const CHANNEL_MESSAGE_TYPES: readonly ChannelMessage["type"][] = ["cc", "note", "program"];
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
    case "custom": {
      // A custom profile must carry an actions map; without it the device could never fire transport.
      if (typeof transport.actions !== "object" || transport.actions === null) {
        throw new Error(`${where}: custom transport must have an actions object`);
      }
      for (const action of TRANSPORT_ACTIONS) {
        const message = transport.actions[action];
        if (message === undefined) continue;
        // The switch in encodeChannelMessage returns undefined (silently) for an unknown type, so
        // gate the type explicitly before encoding.
        if (!CHANNEL_MESSAGE_TYPES.includes((message as ChannelMessage).type)) {
          throw new Error(
            `${where}: custom transport "${action}" has unknown message type "${String((message as { type?: unknown }).type)}"`,
          );
        }
        try {
          requireChannelMessageShape(message);
        } catch (error) {
          throw new Error(`${where}: custom transport "${action}": ${describe(error)}`);
        }
        // Encode exactly as the send path does: encodeTransport uses base 0 and no device bank for
        // custom actions, so validation accepts the same messages the device will actually fire.
        encodeTransport(transport, action, device.channel);
      }
      break;
    }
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
  preset.steps.forEach((step, index) => validateStep(step, index, preset, devices));

  const lengthError = macroLengthError(preset, devices);
  if (lengthError !== undefined) {
    throw new Error(`Macro "${preset.name}": ${lengthError}`);
  }
}

/**
 * Checks one step in three passes. The shape check runs on every step, because the encoders only
 * range-check numbers and would let a mistyped field through: `program: null` encodes as program 0
 * (`null - 0 === 0`), and a transport action like "toString" resolves to a function on a custom
 * profile. Then a step whose device is known is encoded exactly as a send would (`stepError`), and
 * one whose device is missing gets the checks that hold for any device.
 */
function validateStep(step: Step, index: number, preset: Preset, devices: Device[]): void {
  const where = `Macro "${preset.name}": step ${index + 1}`;
  if (!STEP_TYPES.includes(step?.type)) {
    throw new Error(`${where} has unknown type "${String(step?.type)}"`);
  }
  if (step.type !== "wait" && typeof step.deviceId !== "string") {
    throw new Error(`${where} has a missing or invalid device id`);
  }
  try {
    requireStepShape(step);
    // A step whose deviceId resolves to no device is NOT rejected: an export taken after a device
    // was deleted must still restore, and the step simply becomes unavailable ("Missing device")
    // when the macro fires. Its contents are still checked, or it would crash the editor later.
    const device = step.type === "wait" ? undefined : devices.find(({ id }) => id === step.deviceId);
    if (step.type !== "wait" && device === undefined) {
      validateOrphanStep(step);
      return;
    }
    const error = stepError(step, devices);
    if (error !== undefined) {
      throw new Error(error);
    }
  } catch (error) {
    throw new Error(`${where}: ${describe(error)}`);
  }
}

/** Throws unless every field the step's type needs is present with the right JavaScript type. */
function requireStepShape(step: Step): void {
  switch (step.type) {
    case "wait":
      if (typeof step.ms !== "number" || !Number.isFinite(step.ms)) {
        throw new Error("ms must be a number");
      }
      break;
    case "message":
      requireChannelMessageShape(step.message);
      break;
    case "transport":
      if (!TRANSPORT_ACTIONS.includes(step.action)) {
        throw new Error(`transport action must be one of ${TRANSPORT_ACTIONS.join(", ")}`);
      }
      break;
    case "raw":
      if (typeof step.hex !== "string") {
        throw new Error("hex must be a string");
      }
      break;
  }
}

/** Throws unless `message` is a known channel message whose numeric fields are all whole numbers. */
function requireChannelMessageShape(message: ChannelMessage | undefined): void {
  if (typeof message !== "object" || message === null || !CHANNEL_MESSAGE_TYPES.includes(message.type)) {
    throw new Error(`message type must be one of ${CHANNEL_MESSAGE_TYPES.join(", ")}`);
  }
  const fields: Record<ChannelMessage["type"], string[]> = {
    cc: ["controller", "value"],
    note: ["note", "velocity", "durationMs"],
    program: ["program"],
  };
  const values = message as unknown as Record<string, unknown>;
  for (const field of fields[message.type]) {
    if (!Number.isInteger(values[field])) {
      throw new Error(`${field} must be a whole number, got ${JSON.stringify(values[field])}`);
    }
  }
  if (message.type === "program" && message.bank !== undefined && !Number.isInteger(message.bank)) {
    throw new Error(`bank must be a whole number when set, got ${JSON.stringify(message.bank)}`);
  }
}

/**
 * Checks the values of a step whose device is unknown, after its shape has passed. Without the
 * device, its program numbering and bank select are unknown too, so this checks only what holds for
 * any device: the message is in range (a program valid on either base passes) and the hex parses.
 */
function validateOrphanStep(step: Exclude<Step, { type: "wait" }>): void {
  switch (step.type) {
    case "message": {
      const encode = (programBase: Device["programBase"]) =>
        encodeChannelMessage(step.message, { channel: 1, programBase, bankSelect: "both" });
      try {
        encode(0);
      } catch (error) {
        if (step.message.type !== "program") throw error;
        encode(1);
      }
      break;
    }
    case "raw":
      parseHex(step.hex);
      break;
  }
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
  const result = mergeStores(current, incoming, mode);
  // The file's macros were checked against its devices, but a merge can also change devices that
  // saved macros use (an updated device with no transport, a new program base). Check what would
  // actually be saved, so an import can never leave a macro that fails to send.
  result.store.presets.forEach((preset) => validatePreset(preset, result.store.devices));
  return result;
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
