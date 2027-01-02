import { isUtf8 } from "node:buffer";
import { open, stat } from "node:fs/promises";
import { isDataless } from "./dataless.js";

const MAX_READ_BYTES = 512 * 1024;
// FL Studio 2024+ (24/25/26) emits event ID 172 (0xAC) in the DWORD range with a 3-byte payload.
// Reading 4 bytes consumes the next event ID and desyncs the rest of the FLP stream.
const SHORT_DWORD_EVENTS = new Set([172]);
const TEXT_EVENTS = {
  194: "title",
  195: "comment",
  206: "genre",
  207: "artist",
} as const;

export type FlpMetadata = {
  bpm?: number;
  flVersion?: string;
  title?: string;
  artist?: string;
  genre?: string;
  comment?: string;
  ppq?: number;
  channelCount?: number;
};

export type FlpReadResult =
  { status: "ok"; metadata: FlpMetadata } | { status: "dataless" } | { status: "unavailable" };

function cleanText(value: string): string {
  return value.replace(/[\s\0]+$/u, "").trimStart();
}

function decodeText(bytes: Buffer, unicodeVersion: boolean): string {
  // Old or versionless files can still carry UTF-16LE strings.
  const hasWideTerminator = bytes.at(-1) === 0 && bytes.at(-2) === 0;
  const hasWideAscii = bytes.some((byte, index) => index % 2 === 1 && byte === 0 && index < bytes.length - 1);
  const hasUtf8Terminator = bytes.at(-1) === 0 && bytes.at(-2) !== 0 && isUtf8(bytes);
  const useUnicode =
    bytes.length % 2 === 0 && (hasWideTerminator || hasWideAscii || (unicodeVersion && !hasUtf8Terminator));
  return cleanText(bytes.toString(useUnicode ? "utf16le" : "utf8"));
}

export function parseFlpBuffer(buffer: Buffer): FlpMetadata | null {
  return parseFlp(buffer, buffer.length);
}

function parseFlp(buffer: Buffer, fileSize: number): FlpMetadata | null {
  if (buffer.length < 14 || buffer.toString("latin1", 0, 4) !== "FLhd") return null;

  const headerLength = buffer.readUInt32LE(4);
  const dataHeader = 8 + headerLength;
  const dataStart = dataHeader + 8;
  if (
    headerLength < 6 ||
    dataStart > buffer.length ||
    buffer.toString("latin1", dataHeader, dataHeader + 4) !== "FLdt"
  ) {
    return null;
  }

  const dataEnd = dataStart + buffer.readUInt32LE(dataHeader + 4);
  if (dataEnd > fileSize) return null;

  const metadata: FlpMetadata = { channelCount: buffer.readUInt16LE(10), ppq: buffer.readUInt16LE(12) };
  const text = new Map<(typeof TEXT_EVENTS)[keyof typeof TEXT_EVENTS], Buffer>();
  let pos = dataStart;

  events: while (pos < dataEnd && pos < buffer.length) {
    const id = buffer[pos++];
    let length: number;
    if (id < 192) {
      length = id < 64 ? 1 : id < 128 ? 2 : SHORT_DWORD_EVENTS.has(id) ? 3 : 4;
    } else {
      length = 0;
      // Variable-length event sizes use up to five little-endian base-128 bytes.
      for (let shift = 0; ; shift += 7) {
        if (pos >= dataEnd) return null;
        if (pos >= buffer.length) break events;
        const byte = buffer[pos++];
        if (shift === 28 && byte > 0x0f) return null;
        length += (byte & 0x7f) * 2 ** shift;
        if (byte < 0x80) break;
      }
    }

    const end = pos + length;
    if (end > dataEnd) return null;
    // The declared data can continue beyond an intentional bounded file read.
    if (end > buffer.length) break;

    if (id === 156) {
      const bpm = buffer.readUInt32LE(pos);
      if (bpm > 0) metadata.bpm = Math.round(bpm / 10) / 100;
    } else if (id === 66 && metadata.bpm === undefined) {
      const bpm = buffer.readUInt16LE(pos);
      if (bpm > 0) metadata.bpm = bpm;
    } else if (id === 199) {
      const version = cleanText(buffer.toString("ascii", pos, end));
      if (version) metadata.flVersion = version;
    } else if (id === 194 || id === 195 || id === 206 || id === 207) {
      text.set(TEXT_EVENTS[id], buffer.subarray(pos, end));
    }
    pos = end;
  }

  const [major, minor] = (metadata.flVersion ?? "").split(".").map(Number);
  const unicodeVersion = major >= 12 || (major === 11 && minor >= 5);
  for (const [field, bytes] of text) {
    const value = decodeText(bytes, unicodeVersion);
    if (value) metadata[field] = value;
  }
  return metadata;
}

export async function readFlpMetadata(
  filePath: string,
  { maxBytes = MAX_READ_BYTES, platform = process.platform }: { maxBytes?: number; platform?: NodeJS.Platform } = {},
): Promise<FlpReadResult> {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return { status: "unavailable" };
    if (isDataless(info, platform)) return { status: "dataless" };

    const file = await open(filePath, "r");
    try {
      const buffer = Buffer.alloc(Math.min(info.size, maxBytes, MAX_READ_BYTES));
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
        if (bytesRead === 0) return { status: "unavailable" };
        offset += bytesRead;
      }
      const metadata = parseFlp(buffer, info.size);
      return metadata ? { status: "ok", metadata } : { status: "unavailable" };
    } finally {
      await file.close();
    }
  } catch {
    return { status: "unavailable" };
  }
}

export async function parseFlpFile(filePath: string, maxBytes = MAX_READ_BYTES): Promise<FlpMetadata | null> {
  const result = await readFlpMetadata(filePath, { maxBytes });
  return result.status === "ok" ? result.metadata : null;
}
