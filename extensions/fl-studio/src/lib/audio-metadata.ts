import { open, stat } from "node:fs/promises";
import { extname } from "node:path";
import { isDataless } from "./dataless.js";

const MAX_HEADER_BYTES = 256 * 1024;

const FORMATS = {
  wav: "wav",
  aif: "aiff",
  aiff: "aiff",
  aifc: "aiff",
  flac: "flac",
  mp3: "mp3",
  ogg: "ogg",
  oga: "ogg",
  opus: "opus",
  m4a: "m4a",
  aac: "aac",
  wma: "wma",
} as const;

export type AudioFormat = (typeof FORMATS)[keyof typeof FORMATS];
export type AudioMetadata = {
  format: AudioFormat;
  durationSeconds?: number;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  bitrateKbps?: number;
};

export type AudioReadResult =
  { status: "ok"; metadata: AudioMetadata } | { status: "dataless" } | { status: "unavailable" };

type HeaderRead = { offset: number; length: number };
type HeaderParser = Generator<HeaderRead, AudioMetadata | null, Buffer>;

export function formatFromExtension(ext: string): AudioFormat | undefined {
  const key = ext.toLowerCase().replace(/^\./u, "");
  for (const [extension, format] of Object.entries(FORMATS)) {
    if (key === extension) return format;
  }
}

// Chunk lengths include the payload only. The next header starts on a two-byte boundary.
function chunkEnd(offset: number, size: number): number {
  return offset + 8 + size + (size % 2);
}

function* parseWav(fileSize: number): HeaderParser {
  const header = yield { offset: 0, length: 12 };
  const signature = header.toString("ascii", 0, 4);
  if (!["RIFF", "RIFX", "RF64"].includes(signature) || header.toString("ascii", 8, 12) !== "WAVE") return null;
  const read16 = (bytes: Buffer, offset: number) =>
    signature === "RIFX" ? bytes.readUInt16BE(offset) : bytes.readUInt16LE(offset);
  const read32 = (bytes: Buffer, offset: number) =>
    signature === "RIFX" ? bytes.readUInt32BE(offset) : bytes.readUInt32LE(offset);
  let end = read32(header, 4) + 8;
  let offset = 12;
  let rf64DataSize: number | undefined;

  if (signature === "RF64") {
    const chunk = yield { offset, length: 8 };
    const size = chunk.readUInt32LE(4);
    if (chunk.toString("ascii", 0, 4) !== "ds64" || size < 28) return null;
    const ds64 = yield { offset: offset + 8, length: 28 };
    end = Number(ds64.readBigUInt64LE(0)) + 8;
    rf64DataSize = Number(ds64.readBigUInt64LE(8));
    offset = chunkEnd(offset, size);
  }
  if (!Number.isSafeInteger(end) || end > fileSize || end < offset) return null;

  let audio: { channels: number; sampleRate: number; bitDepth?: number; uncompressed: boolean } | undefined;
  let dataSize: number | undefined;
  while (offset + 8 <= end) {
    const chunk = yield { offset, length: 8 };
    const type = chunk.toString("ascii", 0, 4);
    let size = read32(chunk, 4);
    if (type === "data" && size === 0xffffffff && rf64DataSize !== undefined) size = rf64DataSize;
    const next = chunkEnd(offset, size);
    if (!Number.isSafeInteger(next) || next > end) return null;

    if (type === "fmt ") {
      if (size < 16) return null;
      const fmtLength = size >= 40 ? 40 : 16;
      const fmt = yield { offset: offset + 8, length: fmtLength };
      const formatTag = read16(fmt, 0);
      const channels = read16(fmt, 2);
      const sampleRate = read32(fmt, 4);
      const bitDepth = read16(fmt, 14);
      if (!channels || !sampleRate) return null;
      let uncompressed = formatTag === 1 || formatTag === 3;
      if (formatTag === 0xfffe && fmtLength >= 40) {
        const subFormat = read16(fmt, 24);
        uncompressed = subFormat === 1 || subFormat === 3;
      }
      if (uncompressed && !bitDepth) return null;
      audio = { channels, sampleRate, ...(bitDepth ? { bitDepth } : {}), uncompressed };
    } else if (type === "data") {
      dataSize = size;
    }
    if (audio && dataSize !== undefined) {
      const { uncompressed, ...metadata } = audio;
      if (uncompressed && metadata.bitDepth) {
        const bytesPerSecond = (metadata.sampleRate * metadata.channels * metadata.bitDepth) / 8;
        return { format: "wav", ...metadata, durationSeconds: dataSize / bytesPerSecond };
      }
      return { format: "wav", ...metadata };
    }
    offset = next;
  }
  return null;
}

function* parseAiff(fileSize: number): HeaderParser {
  const header = yield { offset: 0, length: 12 };
  const type = header.toString("ascii", 8, 12);
  const end = header.readUInt32BE(4) + 8;
  if (header.toString("ascii", 0, 4) !== "FORM" || (type !== "AIFF" && type !== "AIFC") || end > fileSize) {
    return null;
  }

  for (let offset = 12; offset + 8 <= end;) {
    const chunk = yield { offset, length: 8 };
    const size = chunk.readUInt32BE(4);
    const next = chunkEnd(offset, size);
    if (next > end) return null;
    if (chunk.toString("ascii", 0, 4) === "COMM") {
      if (size < 18) return null;
      const comm = yield { offset: offset + 8, length: 18 };
      const channels = comm.readUInt16BE(0);
      const frames = comm.readUInt32BE(2);
      const bitDepth = comm.readUInt16BE(6);
      const exponent = comm.readUInt16BE(8);
      const mantissa = comm.readBigUInt64BE(10);
      if (!channels || !bitDepth || exponent === 0 || exponent >= 0x7fff || mantissa < 0x8000000000000000n) {
        return null;
      }

      // The 80-bit extended format stores the leading integer bit explicitly.
      const sampleRate = (Number(mantissa) / 2 ** 63) * 2 ** (exponent - 16383);
      const durationSeconds = frames / sampleRate;
      if (sampleRate <= 0 || !Number.isFinite(sampleRate) || !Number.isFinite(durationSeconds)) return null;
      return { format: "aiff", sampleRate, channels, bitDepth, durationSeconds };
    }
    offset = next;
  }
  return null;
}

function* parseFlac(): HeaderParser {
  const head = yield { offset: 0, length: 42 };
  if (head.toString("ascii", 0, 4) !== "fLaC" || (head[4] & 0x7f) !== 0 || head.readUIntBE(5, 3) !== 34) {
    return null;
  }
  const stream = head.readUInt32BE(18);
  const sampleRate = stream >>> 12;
  const channels = ((stream >>> 9) & 0x7) + 1;
  const bitDepth = ((stream >>> 4) & 0x1f) + 1;
  const samples = (stream & 0xf) * 2 ** 32 + head.readUInt32BE(22);
  if (!sampleRate || bitDepth < 4) return null;
  return {
    format: "flac",
    sampleRate,
    channels,
    bitDepth,
    ...(samples ? { durationSeconds: samples / sampleRate } : {}),
  };
}

// MPEG layer codes index these tables as Layer I, II and III, respectively.
const MPEG1_BITRATES = [
  [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
];
const MPEG2_LAYER1_BITRATES = [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256];
const MPEG2_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const MPEG1_SAMPLE_RATES = [44_100, 48_000, 32_000];

function readId3End(head: Buffer): number | null {
  if (head.toString("ascii", 0, 3) !== "ID3") return 0;
  if (head.length < 10 || head[3] < 2 || head[3] > 4) return null;
  let size = 0;
  for (const byte of head.subarray(6, 10)) {
    if (byte >= 128) return null;
    size = size * 128 + byte;
  }
  const footerSize = head[3] === 4 && (head[5] & 0x10) !== 0 ? 10 : 0;
  return 10 + size + footerSize;
}

function parseMp3Frames(head: Buffer, audioBytes: number): AudioMetadata | null {
  for (let offset = 0; offset + 4 <= head.length; offset++) {
    if (head[offset] !== 0xff || (head[offset + 1] & 0xe0) !== 0xe0) continue;
    const version = (head[offset + 1] >>> 3) & 0x3;
    const layer = 4 - ((head[offset + 1] >>> 1) & 0x3);
    const rateIndex = (head[offset + 2] >>> 2) & 0x3;
    if (version === 1 || layer === 4 || rateIndex === 3 || (head[offset + 3] & 0x3) === 2) continue;

    const mpeg1 = version === 3;
    const table = mpeg1 ? MPEG1_BITRATES[layer - 1] : layer === 1 ? MPEG2_LAYER1_BITRATES : MPEG2_BITRATES;
    const bitrateKbps = table[head[offset + 2] >>> 4];
    if (!bitrateKbps) continue;

    const sampleRate = MPEG1_SAMPLE_RATES[rateIndex] / (mpeg1 ? 1 : version === 2 ? 2 : 4);
    const padding = (head[offset + 2] >>> 1) & 1;
    const channels = head[offset + 3] >>> 6 === 3 ? 1 : 2;
    const samplesPerFrame = layer === 1 ? 384 : layer === 3 && !mpeg1 ? 576 : 1152;
    const slotSize = layer === 1 ? 4 : 1;
    const frameBytes =
      (Math.floor((samplesPerFrame * bitrateKbps * 125) / (sampleRate * slotSize)) + padding) * slotSize;
    if (offset + frameBytes > audioBytes) continue;

    let durationSeconds = ((audioBytes - offset) * 8) / (bitrateKbps * 1000);
    if (layer === 3) {
      const sideInfoBytes = mpeg1 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17;
      const crcBytes = (head[offset + 1] & 1) === 0 ? 2 : 0;
      const xingOffset = offset + 4 + crcBytes + sideInfoBytes;
      if (xingOffset + 12 <= Math.min(head.length, offset + frameBytes)) {
        const tag = head.toString("ascii", xingOffset, xingOffset + 4);
        if ((tag === "Xing" || tag === "Info") && (head.readUInt32BE(xingOffset + 4) & 1) !== 0) {
          const frames = head.readUInt32BE(xingOffset + 8);
          if (frames > 0) durationSeconds = (frames * samplesPerFrame) / sampleRate;
        }
      }
    }
    return { format: "mp3", sampleRate, channels, bitrateKbps, durationSeconds };
  }
  return null;
}

function* parseMp3(fileSize: number, availableBytes: number): HeaderParser {
  const header = yield { offset: 0, length: Math.min(10, availableBytes) };
  const id3End = readId3End(header);
  if (id3End === null || id3End + 4 > availableBytes) return null;
  const offset = id3End || header.length;
  const length = Math.min(availableBytes - offset, MAX_HEADER_BYTES - header.length);
  if (!length) return parseMp3Frames(header, fileSize);
  const audio = yield { offset, length };
  return parseMp3Frames(id3End ? audio : Buffer.concat([header, audio]), fileSize - id3End);
}

// The same parser can read contiguous test buffers or seek through large on-disk chunks.
function* parseHeader(fileSize: number, format: AudioFormat, availableBytes = fileSize): HeaderParser {
  if (format === "wav") return yield* parseWav(fileSize);
  if (format === "aiff") return yield* parseAiff(fileSize);
  if (format === "flac") return yield* parseFlac();
  if (format === "mp3") return yield* parseMp3(fileSize, availableBytes);
  return { format };
}

export function parseAudioHeader(head: Buffer, fileSize: number, format: AudioFormat): AudioMetadata | null {
  if (!Number.isSafeInteger(fileSize) || fileSize < 0) return null;
  const availableBytes = Math.min(head.length, fileSize);
  const parser = parseHeader(fileSize, format, availableBytes);
  let remaining = MAX_HEADER_BYTES;
  let next = parser.next();
  while (!next.done) {
    const { offset, length } = next.value;
    if (offset + length > availableBytes || length > remaining) return null;
    remaining -= length;
    next = parser.next(head.subarray(offset, offset + length));
  }
  return next.value;
}

export async function readAudioMetadata(
  path: string,
  { platform = process.platform }: { platform?: NodeJS.Platform } = {},
): Promise<AudioReadResult> {
  const format = formatFromExtension(extname(path));
  if (!format) return { status: "unavailable" };

  try {
    const stats = await stat(path);
    if (!stats.isFile()) return { status: "unavailable" };
    if (isDataless(stats, platform)) return { status: "dataless" };

    const file = await open(path, "r");
    try {
      const { size } = stats;
      const parser = parseHeader(size, format);
      let remaining = MAX_HEADER_BYTES;
      let next = parser.next();
      while (!next.done) {
        const { offset, length } = next.value;
        if (offset + length > size || length > remaining) return { status: "unavailable" };
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await file.read(buffer, 0, length, offset);
        if (bytesRead !== length) return { status: "unavailable" };
        remaining -= bytesRead;
        next = parser.next(buffer);
      }
      return next.value ? { status: "ok", metadata: next.value } : { status: "unavailable" };
    } finally {
      await file.close();
    }
  } catch {
    return { status: "unavailable" };
  }
}

export async function parseAudioFile(path: string): Promise<AudioMetadata | null> {
  const result = await readAudioMetadata(path);
  return result.status === "ok" ? result.metadata : null;
}
