import type { Destination } from "./destinations";
import {
  encodeChannelMessage,
  encodeTransport,
  immediately,
  parseHex,
  requireMilliseconds,
  type TimedBytes,
} from "./encoding";
import { matchDevicePort } from "./matching";
import type { Device, Preset, Step } from "./model";
import type { ScheduledMessage, SendResult } from "./sending";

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
      // Unknown deviceId: treated like an unavailable device, labelled with the raw id so the
      // feedback still names something recognisable (recorded as a low-confidence assumption).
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

function requireOffset(offsetMs: number): number {
  if (offsetMs > MAX_OFFSET_MS) {
    throw new Error("Macro is longer than 10 minutes");
  }
  return offsetMs;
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
