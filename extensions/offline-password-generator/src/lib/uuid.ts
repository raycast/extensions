import { randomBytes as cryptoRandomBytes } from "node:crypto";
import { ByteSourceError, readRandomBytes, type ByteSource } from "./bytes";
import { type UuidVersion } from "./developer-settings";

export const UUID_V4_ENTROPY_BITS = 122;
export const UUID_V7_ENTROPY_BITS = 74;
export const UUID_NOTE = "This is an identifier, not a password or signing key.";
export const UUID_V7_TIMESTAMP_NOTE =
  "The timestamp is not random entropy. UUIDs from the same millisecond are not ordered.";
export const MAX_UUID_TIMESTAMP_MS = 2 ** 48 - 1;

export type UuidFormatOptions = {
  uppercase: boolean;
  hyphens: boolean;
  braces: boolean;
};

export function generateUuid(version: UuidVersion, source: ByteSource = cryptoRandomBytes, timestampMs = 0): Buffer {
  if (version !== "v4" && version !== "v7") {
    throw new ByteSourceError();
  }
  if (version === "v7" && !validTimestamp(timestampMs)) {
    throw new ByteSourceError();
  }
  const bytes = readRandomBytes(16, source);
  if (version === "v4") {
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    return bytes;
  }
  writeUint48(bytes, timestampMs);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return bytes;
}

export function formatUuid(bytes: Buffer, options: UuidFormatOptions): string {
  if (bytes.length !== 16) {
    throw new ByteSourceError();
  }
  const hex = bytes.toString("hex");
  const body = options.hyphens
    ? `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    : hex;
  const cased = options.uppercase ? body.toUpperCase() : body;
  return options.braces ? `{${cased}}` : cased;
}

export function uuidRandomEntropyBits(bytes: Buffer): typeof UUID_V4_ENTROPY_BITS | typeof UUID_V7_ENTROPY_BITS | null {
  if (bytes.length !== 16) {
    return null;
  }
  const version = (bytes[6] ?? 0) >> 4;
  if (version === 4) {
    return UUID_V4_ENTROPY_BITS;
  }
  if (version === 7) {
    return UUID_V7_ENTROPY_BITS;
  }
  return null;
}

export function readUuidTimestamp(bytes: Buffer): number | null {
  if (uuidRandomEntropyBits(bytes) !== UUID_V7_ENTROPY_BITS) {
    return null;
  }
  let value = 0n;
  for (let index = 0; index < 6; index += 1) {
    value = (value << 8n) | BigInt(bytes[index] ?? 0);
  }
  return Number(value);
}

function validTimestamp(timestampMs: number): boolean {
  return Number.isInteger(timestampMs) && timestampMs >= 0 && timestampMs <= MAX_UUID_TIMESTAMP_MS;
}

function writeUint48(bytes: Buffer, timestampMs: number): void {
  let value = BigInt(timestampMs);
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = Number(value & 0xffn);
    value >>= 8n;
  }
}
