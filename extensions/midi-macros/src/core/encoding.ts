import { ChannelMessage, Device, TransportAction, TransportProfile } from "./model";

const STATUS_PROGRAM_CHANGE = 0xc0;
const STATUS_CONTROL_CHANGE = 0xb0;
const STATUS_NOTE_ON = 0x90;
const STATUS_NOTE_OFF = 0x80;

/** Channel Mode controllers that silence a channel: everything sounding, or just held notes. */
export const CC_ALL_SOUND_OFF = 120;
export const CC_ALL_NOTES_OFF = 123;

const SYSEX_START = 0xf0;
const SYSEX_END = 0xf7;

/** One complete MIDI message, and how long after the start of its step to send it. */
export interface TimedBytes {
  bytes: number[];
  delayMs: number;
}

export function immediately(bytes: number[]): TimedBytes {
  return { bytes, delayMs: 0 };
}

/** Guards a length of time. Number.isFinite also rejects NaN. */
export function requireMilliseconds(ms: number, label: string): number {
  if (!Number.isFinite(ms) || ms < 0) {
    throw new Error(`${label} must be 0 ms or more, got ${ms}`);
  }
  return ms;
}

/**
 * Parses a raw/SysEx step's hex string into a MIDI byte array. Whitespace is purely cosmetic in
 * the device form (users paste manuals' spaced byte pairs), so any run of whitespace is stripped
 * and the remaining digits are read as consecutive bytes — this means "C0 04" and "C004" are equal,
 * and whitespace is never required to fall on a byte boundary. The result must be exactly one
 * complete, valid MIDI message, because each scheduled message holds only one.
 */
export function parseHex(hex: string): number[] {
  const digits = hex.replace(/\s+/g, "");
  if (digits.length === 0) {
    throw new Error("Hex is empty");
  }
  if (digits.length % 2 !== 0) {
    throw new Error(`Hex must have an even number of digits, got "${hex}"`);
  }
  if (!/^[0-9a-fA-F]+$/.test(digits)) {
    throw new Error(`Hex contains a non-hex character: "${hex}"`);
  }
  const bytes: number[] = [];
  for (let i = 0; i < digits.length; i += 2) {
    bytes.push(parseInt(digits.slice(i, i + 2), 16));
  }
  requireOneCompleteMessage(bytes, hex);
  return bytes;
}

// Total length by status byte. Channel messages are keyed by their high nibble, and SysEx is absent
// because its length varies. F4, F5, F9 and FD are undefined in the MIDI standard.
const CHANNEL_MESSAGE_LENGTHS: Record<number, number> = { 0x8: 3, 0x9: 3, 0xa: 3, 0xb: 3, 0xc: 2, 0xd: 2, 0xe: 3 };
const SYSTEM_MESSAGE_LENGTHS: Record<number, number> = {
  0xf1: 2,
  0xf2: 3,
  0xf3: 2,
  0xf6: 1,
  0xf8: 1,
  0xfa: 1,
  0xfb: 1,
  0xfc: 1,
  0xfe: 1,
  0xff: 1,
};

/** Throws unless `bytes` is one complete MIDI message. `hex` is the user's input, for the error. */
function requireOneCompleteMessage(bytes: number[], hex: string): void {
  const status = bytes[0];
  if (status < 0x80) {
    throw new Error(`MIDI message must start with a status byte (80-FF), got "${hex}"`);
  }

  let data = bytes.slice(1);
  if (status === SYSEX_START) {
    if (bytes[bytes.length - 1] !== SYSEX_END) {
      throw new Error(`SysEx message must end with F7, got "${hex}"`);
    }
    data = bytes.slice(1, -1);
  } else {
    const length = CHANNEL_MESSAGE_LENGTHS[status >> 4] ?? SYSTEM_MESSAGE_LENGTHS[status];
    if (length === undefined) {
      throw new Error(
        `"${hex}" starts with ${status.toString(16).toUpperCase()}, which is not a valid MIDI status byte`,
      );
    }
    if (bytes.length !== length) {
      throw new Error(`MIDI message must be ${length} ${length === 1 ? "byte" : "bytes"} long, got "${hex}"`);
    }
  }

  if (data.some((byte) => byte > 0x7f)) {
    throw new Error(`MIDI data bytes must be 00-7F, got "${hex}"`);
  }
}

/** A channel's human-facing number (1-16) maps to the low nibble (0-15) of a status byte. */
function channelNibble(channel: number): number {
  if (!Number.isInteger(channel) || channel < 1 || channel > 16) {
    throw new Error(`Channel must be 1-16, got ${channel}`);
  }
  return channel - 1;
}

/** Guards a value that must land in a single 7-bit MIDI data byte. */
function dataByte(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 127) {
    throw new Error(`${label} must be 0-127, got ${value}`);
  }
  return value;
}

/**
 * Encodes a Program Change. Returns a list of messages because bank select, when the device
 * uses it, is sent immediately before the Program Change as its own message(s).
 */
export function encodeProgramChange(input: {
  program: number;
  channel: number;
  programBase: Device["programBase"];
  bankSelect: Device["bankSelect"];
  bank?: number;
}): number[][] {
  const { program, channel, programBase, bankSelect, bank } = input;
  const status = STATUS_PROGRAM_CHANGE | channelNibble(channel);
  const data = dataByte(program - programBase, `Program ${program} with base ${programBase}`);
  return [...bankSelectMessages(channel, bankSelect, bank), [status, data]];
}

export function encodeControlChange(input: { controller: number; value: number; channel: number }): number[] {
  const { controller, value, channel } = input;
  const status = STATUS_CONTROL_CHANGE | channelNibble(channel);
  return [status, dataByte(controller, "Controller"), dataByte(value, "Value")];
}

const CONTROLLER_BANK_MSB = 0; // CC0
const CONTROLLER_BANK_LSB = 32; // CC32

/**
 * Bank select messages that precede a Program Change. Which controllers are used, and how `bank`
 * is interpreted, depends on the device's `bankSelect` convention. `both` treats `bank`
 * as a 14-bit value split across CC0 (MSB) and CC32 (LSB); the others treat it as a plain 7-bit CC.
 * Without a bank nothing is sent, so the hardware stays on its current bank.
 */
function bankSelectMessages(channel: number, bankSelect: Device["bankSelect"], bank?: number): number[][] {
  if (bankSelect === "none" || bank === undefined) return [];
  switch (bankSelect) {
    case "cc0":
      return [encodeControlChange({ controller: CONTROLLER_BANK_MSB, value: bank, channel })];
    case "cc32":
      return [encodeControlChange({ controller: CONTROLLER_BANK_LSB, value: bank, channel })];
    case "both": {
      if (!Number.isInteger(bank) || bank < 0 || bank > 16383) {
        throw new Error(`Bank must be 0-16383 for "both", got ${bank}`);
      }
      return [
        encodeControlChange({ controller: CONTROLLER_BANK_MSB, value: (bank >> 7) & 0x7f, channel }),
        encodeControlChange({ controller: CONTROLLER_BANK_LSB, value: bank & 0x7f, channel }),
      ];
    }
  }
}

/** Raw Note On bytes. `encodeChannelMessage` adds the matching Note Off. */
export function noteOnBytes(input: { note: number; velocity: number; channel: number }): number[] {
  const { note, velocity, channel } = input;
  const status = STATUS_NOTE_ON | channelNibble(channel);
  return [status, dataByte(note, "Note"), dataByte(velocity, "Velocity")];
}

/** Raw Note Off bytes, using a release velocity of 0. */
export function noteOffBytes(input: { note: number; channel: number }): number[] {
  const { note, channel } = input;
  const status = STATUS_NOTE_OFF | channelNibble(channel);
  return [status, dataByte(note, "Note"), 0];
}

// MIDI System Realtime bytes. Realtime transport carries no channel or Record action.
const REALTIME_START = 0xfa;
const REALTIME_CONTINUE = 0xfb;
const REALTIME_STOP = 0xfc;

const REALTIME_BYTES: Partial<Record<TransportAction, number>> = {
  play: REALTIME_START,
  continue: REALTIME_CONTINUE,
  stop: REALTIME_STOP,
};

// MMC command bytes inside an `F0 7F <deviceId> 06 <cmd> F7` SysEx frame. MMC has no Continue.
const MMC_SUB_ID = 0x06; // MMC command sub-ID in the Universal Real Time SysEx frame
const MMC_COMMANDS: Partial<Record<TransportAction, number>> = {
  stop: 0x01,
  play: 0x02,
  record: 0x06,
};

/**
 * Encodes a transport action for a device's transport profile, returning the MIDI message(s).
 *
 * Each profile supports only a subset of actions; an unsupported action throws rather than send
 * something the hardware cannot interpret. `channel` is the device channel, used only by `custom`
 * actions, since realtime and MMC are channel-less.
 */
export function encodeTransport(profile: TransportProfile, action: TransportAction, channel: number): TimedBytes[] {
  switch (profile.type) {
    case "none":
      throw new Error("Device has no transport");
    case "realtime": {
      const byte = REALTIME_BYTES[action];
      if (byte === undefined) {
        throw new Error(`Realtime transport does not support "${action}"`);
      }
      return [immediately([byte])];
    }
    case "mmc": {
      const command = MMC_COMMANDS[action];
      if (command === undefined) {
        throw new Error(`MMC transport does not support "${action}"`);
      }
      const deviceId = dataByte(profile.deviceId, "MMC device id");
      return [immediately([0xf0, 0x7f, deviceId, MMC_SUB_ID, command, 0xf7])];
    }
    case "custom": {
      const message = profile.actions[action];
      if (message === undefined) {
        throw new Error(`This device's transport does not support "${action}"`);
      }
      // There is no device program display here, so a Program Change uses base 0 and only its own
      // optional bank.
      return encodeChannelMessage(message, { channel, programBase: 0, bankSelect: "cc0" });
    }
  }
}

/** Encodes a channel message, holding a note for its duration. */
export function encodeChannelMessage(
  message: ChannelMessage,
  { channel, programBase, bankSelect }: Pick<Device, "channel" | "programBase" | "bankSelect">,
): TimedBytes[] {
  switch (message.type) {
    case "cc":
      return [immediately(encodeControlChange({ controller: message.controller, value: message.value, channel }))];
    case "program":
      return encodeProgramChange({
        program: message.program,
        channel,
        programBase,
        bankSelect,
        bank: message.bank,
      }).map(immediately);
    case "note":
      return [
        immediately(noteOnBytes({ note: message.note, velocity: message.velocity, channel })),
        {
          bytes: noteOffBytes({ note: message.note, channel }),
          delayMs: requireMilliseconds(message.durationMs, "Note duration"),
        },
      ];
  }
}
