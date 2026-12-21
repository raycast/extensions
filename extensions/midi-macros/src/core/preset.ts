import type { Destination } from "./destinations";
import {
  encodeChannelMessage,
  encodeTransport,
  immediately,
  parseHex,
  requireMilliseconds,
  type TimedBytes,
} from "./encoding";
import { describe } from "./errors";
import { matchDevicePort } from "./matching";
import type { Device, Preset, Step } from "./model";
import type { ScheduledMessage, SendResult } from "./sending";
import type { Store } from "./storage";

/** Swift rejects any message later than this, so a preset that runs longer could only be sent in part. */
const MAX_OFFSET_MS = 600_000;

/** The device a message is for. The id tells apart devices that share a name. */
export type Recipient = Pick<Device, "id" | "name">;

/** The result of turning a preset into a sendable batch. */
export interface EncodedPreset {
  /** The batch handed to Swift, in step order. A Note Off can be later than the messages after it. */
  messages: ScheduledMessage[];
  /** The device each message is for, at the same index as in `messages` and in Swift's results. */
  recipients: Recipient[];
  /** Names of the devices skipped because their port could not be resolved, one per device. */
  unavailable: string[];
}

/**
 * Encodes a preset into a batch of scheduled MIDI messages.
 *
 * Validation is all-or-nothing: every step whose device resolves to a Device is encoded up front,
 * so a single invalid step (bad value or timing, malformed hex, unsupported transport) throws and
 * nothing is returned. Unavailable devices are NOT an error — their steps are skipped and their names
 * collected — but their steps are still validated, because "unavailable" is a runtime condition
 * that must not hide a broken preset.
 *
 * Waits never emit a message but always advance the cumulative offset, so partial sends keep the
 * same timing as a full send.
 */
export function encodePreset(preset: Preset, devices: Device[], destinations: Destination[]): EncodedPreset {
  const byId = new Map(devices.map((device) => [device.id, device]));

  const messages: ScheduledMessage[] = [];
  const recipients: Recipient[] = [];
  const unavailable = new Map<string, string>(); // device id -> name
  let offsetMs = 0;

  for (const step of preset.steps) {
    if (step.type === "wait") {
      offsetMs = requireOffset(offsetMs + requireMilliseconds(step.ms, "Wait"));
      continue;
    }

    const device = byId.get(step.deviceId);
    if (device === undefined) {
      // Unknown deviceId: treated like an unavailable device, labeled with the raw id so the
      // feedback still names something recognizable (recorded as a low-confidence assumption).
      unavailable.set(step.deviceId, step.deviceId);
      continue;
    }

    // Encode first so an invalid step throws regardless of whether its device is reachable: a
    // broken preset must surface even when the device happens to be offline (all-or-nothing).
    const encoded = encodeStep(step, device).map(({ bytes, delayMs }) => ({
      bytes,
      offsetMs: requireOffset(offsetMs + delayMs),
    }));

    const match = matchDevicePort(destinations, device.port);
    if (match.status === "unavailable") {
      unavailable.set(device.id, device.name);
      continue;
    }

    for (const message of encoded) {
      messages.push({ uniqueId: match.uniqueId, ...message });
      recipients.push({ id: device.id, name: device.name });
    }
  }

  return { messages, recipients, unavailable: [...unavailable.values()] };
}

/** The devices a batch has messages for, so a caller can act on just the ports it used. */
export function devicesSentTo(devices: Device[], { recipients }: Pick<EncodedPreset, "recipients">): Device[] {
  const ids = new Set(recipients.map(({ id }) => id));
  return devices.filter(({ id }) => ids.has(id));
}

const TOO_LONG = "Macro is longer than 10 minutes";

function requireOffset(offsetMs: number): number {
  if (offsetMs > MAX_OFFSET_MS) {
    throw new Error(TOO_LONG);
  }
  return offsetMs;
}

/**
 * Why one step could never be sent, or undefined when it can. Uses the same encoders as
 * `encodePreset`, so the editor flags exactly the steps a send would reject.
 *
 * A step whose device is missing is not an error here: a send skips it as unavailable, and the
 * editor already shows the device as missing. Checking one step at a time lets the editor accept a
 * fix or a new step without being blocked by some other, already-broken step.
 */
export function stepError(step: Step, devices: Device[]): string | undefined {
  try {
    if (step.type === "wait") {
      requireMilliseconds(step.ms, "Wait");
      return undefined;
    }
    const device = devices.find((candidate) => candidate.id === step.deviceId);
    if (device !== undefined) {
      encodeStep(step, device);
    }
    return undefined;
  } catch (error) {
    return describe(error);
  }
}

/**
 * The macro-wide check `stepError` cannot make: whether the macro runs past Swift's ten-minute
 * limit, counting waits and each note's Note Off. Invalid steps add nothing, since `stepError`
 * reports them on their own.
 */
export function macroLengthError(preset: Preset, devices: Device[]): string | undefined {
  const byId = new Map(devices.map((device) => [device.id, device]));
  let offsetMs = 0;
  let endMs = 0;
  for (const step of preset.steps) {
    if (stepError(step, devices) !== undefined) {
      continue;
    }
    if (step.type === "wait") {
      offsetMs += step.ms;
      endMs = Math.max(endMs, offsetMs);
      continue;
    }
    const device = byId.get(step.deviceId);
    if (device !== undefined) {
      for (const { delayMs } of encodeStep(step, device)) {
        endMs = Math.max(endMs, offsetMs + delayMs);
      }
    }
  }
  return endMs > MAX_OFFSET_MS ? TOO_LONG : undefined;
}

/** Encodes a single non-wait step to its MIDI messages. Throws on any invalid value. */
function encodeStep(step: Exclude<Step, { type: "wait" }>, device: Device): TimedBytes[] {
  switch (step.type) {
    case "message":
      return encodeChannelMessage(step.message, device);
    case "transport":
      return encodeTransport(device.transport, step.action, device.channel);
    case "raw":
      return [immediately(parseHex(step.hex))];
  }
}

/** A saved macro that an edit would break, with why its first broken step could no longer be sent. */
export interface BrokenMacro {
  preset: Preset;
  error: string;
}

/**
 * The macros a device edit would break: those with a step on this device that is sendable with the
 * saved device but not with `next` (transport set to none, a program the new base cannot reach, a
 * bank the new bank select cannot send). The device form refuses such an edit, so a change in one
 * place can't quietly leave macros that fail to send, export or import.
 *
 * Only steps the edit itself breaks count. A step that was already broken is left to the macro
 * editor, so an edit that might repair it is never refused because of it.
 */
export function macrosBrokenByDevice(next: Device, store: Pick<Store, "devices" | "presets">): BrokenMacro[] {
  const saved = store.devices.find((device) => device.id === next.id);
  const broken: BrokenMacro[] = [];
  for (const preset of store.presets) {
    for (const step of preset.steps) {
      if (step.type === "wait" || step.deviceId !== next.id) {
        continue;
      }
      const error = stepError(step, [next]);
      if (error !== undefined && (saved === undefined || stepError(step, [saved]) === undefined)) {
        broken.push({ preset, error });
        break;
      }
    }
  }
  return broken;
}

/**
 * Builds the HUD text for a completed send. `results` is what Swift returned for the
 * encoded messages, in the same order. Counts are of devices, and a device counts as sent only if
 * all of its messages were.
 */
export function summarizeSend(
  presetName: string,
  { recipients, unavailable }: Pick<EncodedPreset, "recipients" | "unavailable">,
  results: SendResult[],
): string {
  const connected = new Map(recipients.map(({ id, name }) => [id, name]));
  const failed = new Map(recipients.filter((_, index) => !results[index]?.isSent).map(({ id, name }) => [id, name]));

  if (connected.size === 0) {
    return `${presetName}: nothing sent. No devices connected`;
  }
  if (unavailable.length === 0 && failed.size === 0) {
    return presetName;
  }

  const total = connected.size + unavailable.length;
  const outcome = results.some(({ isSent }) => isSent)
    ? `sent to ${connected.size - failed.size} of ${total}`
    : "nothing sent";
  const problems = [
    ...(unavailable.length > 0 ? [`${unavailable.join(", ")} not connected`] : []),
    ...(failed.size > 0 ? [`${[...failed.values()].join(", ")} failed`] : []),
  ];
  return `${presetName}: ${[outcome, ...problems].join(". ")}`;
}
