/* Offline Mac Tools - Pure TypeScript EXIF/GPS Parser & Lossless JPEG Scrubber
 * 100% offline local binary processing. Zero network calls, zero third-party runtime dependencies.
 */

export type ImageFormat = "JPEG" | "PNG" | "WebP" | "HEIC" | "AVIF" | "Unknown";

export type PrivacyRiskLevel = "high" | "medium" | "none";

export interface RawTag {
  group: string;
  tagHex: string;
  name: string;
  value: string;
}

export interface GpsMetadata {
  latitude: number;
  longitude: number;
  decimalFormatted: string;
  dms: string;
  altitudeMeters: number | null;
  dateStamp: string;
}

export interface ImageSummary {
  camera: string;
  make: string;
  model: string;
  lens: string;
  focalLength: string;
  aperture: string;
  shutterSpeed: string;
  iso: string;
  dateTaken: string;
  dateRaw: string;
  dimensions: string;
  width: number | null;
  height: number | null;
  orientation: string;
  software: string;
  artist: string;
  copyright: string;
  exposureProgram: string;
  whiteBalance: string;
}

export interface SegmentInfo {
  marker: number;
  name: string;
  offset: number;
  length: number;
  isMetadata: boolean;
  preservedOnScrub: boolean;
}

export interface ImageMetadata {
  fileName: string;
  format: ImageFormat;
  byteLength: number;
  byteSizeFormatted: string;
  tiffEndian: string;
  summary: ImageSummary;
  gps: GpsMetadata | null;
  privacyRisk: PrivacyRiskLevel;
  hasGps: boolean;
  hasExif: boolean;
  hasOrientationOnlyExif: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasApp12: boolean;
  hasNonColorApp14: boolean;
  hasNonIccApp2: boolean;
  hasOtherAppMetadata: boolean;
  hasCom: boolean;
  hasTrailingData: boolean;
  trailingByteCount: number;
  isTruncated: boolean;
  hasValidStructure: boolean;
  hasIccProfile: boolean;
  hasAnyMetadata: boolean;
  metadataKinds: string[];
  exifTagCount: number;
  rawTags: RawTag[];
  segments: SegmentInfo[];
  canLosslessScrub: boolean;
}

export interface ScrubOptions {
  /** Preserve APP2 ICC_PROFILE segments so sRGB / Display P3 colors never shift. Defaults to true. */
  preserveIccProfile?: boolean;
  /** Preserve EXIF Orientation (tags 2..8) via a minimal 1-tag Orientation-only APP1 segment. Defaults to true. */
  preserveOrientation?: boolean;
}

export interface ScrubSegmentRecord {
  marker: number;
  label: string;
  bytes: number;
}

export interface ScrubResult {
  cleanBytes: Uint8Array;
  originalBytes: number;
  cleanByteLength: number;
  bytesRemoved: number;
  removedSegments: ScrubSegmentRecord[];
  preservedSegments: ScrubSegmentRecord[];
  preservedIccProfile: boolean;
  preservedOrientation: number | null;
  verifiedClean: boolean;
  verification: ImageMetadata;
}

const EXIF_ORIENTATION: Record<number, string> = {
  1: "1 (Normal)",
  2: "2 (Flipped horizontally)",
  3: "3 (Rotated 180 deg)",
  4: "4 (Flipped vertically)",
  5: "5 (Transposed)",
  6: "6 (Rotated 90 deg CW)",
  7: "7 (Transverse)",
  8: "8 (Rotated 90 deg CCW)",
};

const EXPOSURE_PROGRAMS: Record<number, string> = {
  0: "Not defined",
  1: "Manual",
  2: "Program AE",
  3: "Aperture Priority",
  4: "Shutter Priority",
  5: "Creative",
  6: "Action",
  7: "Portrait",
  8: "Landscape",
};

const WHITE_BALANCE: Record<number, string> = {
  0: "Auto",
  1: "Manual",
};

const TAG_NAMES_IFD0: Record<number, string> = {
  0x010e: "ImageDescription",
  0x010f: "Make",
  0x0110: "Model",
  0x0112: "Orientation",
  0x011a: "XResolution",
  0x011b: "YResolution",
  0x0128: "ResolutionUnit",
  0x0131: "Software",
  0x0132: "ModifyDate",
  0x013b: "Artist",
  0x8298: "Copyright",
  0x8769: "ExifIFDPointer",
  0x8825: "GPSInfoIFDPointer",
};

const TAG_NAMES_EXIF: Record<number, string> = {
  0x829a: "ExposureTime",
  0x829d: "FNumber",
  0x8822: "ExposureProgram",
  0x8827: "ISO",
  0x9000: "ExifVersion",
  0x9003: "DateTimeOriginal",
  0x9004: "CreateDate",
  0x9010: "OffsetTime",
  0x9011: "OffsetTimeOriginal",
  0x9012: "OffsetTimeDigitized",
  0x9201: "ShutterSpeedValue",
  0x9202: "ApertureValue",
  0x9204: "ExposureBiasValue",
  0x9207: "MeteringMode",
  0x9209: "Flash",
  0x920a: "FocalLength",
  0xa001: "ColorSpace",
  0xa002: "PixelXDimension",
  0xa003: "PixelYDimension",
  0xa403: "WhiteBalance",
  0xa405: "FocalLengthIn35mmFormat",
  0xa420: "ImageUniqueID",
  0xa430: "OwnerName",
  0xa431: "SerialNumber",
  0xa432: "LensSpecification",
  0xa433: "LensMake",
  0xa434: "LensModel",
};

const TAG_NAMES_GPS: Record<number, string> = {
  0x0000: "GPSVersionID",
  0x0001: "GPSLatitudeRef",
  0x0002: "GPSLatitude",
  0x0003: "GPSLongitudeRef",
  0x0004: "GPSLongitude",
  0x0005: "GPSAltitudeRef",
  0x0006: "GPSAltitude",
  0x0007: "GPSTimeStamp",
  0x0010: "GPSImgDirectionRef",
  0x0011: "GPSImgDirection",
  0x001d: "GPSDateStamp",
};

// Binary signature for JFIF APP0 header ("JFIF\0")
const JFIF_APP0_MAGIC = new Uint8Array([0x4a, 0x46, 0x49, 0x46, 0x00]);

// Binary signature for Adobe XMP APP1 header (28 ASCII bytes: standard XMP namespace prefix)
const XMP_APP1_MAGIC = new Uint8Array([
  0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0x2f, 0x6e, 0x73, 0x2e, 0x61, 0x64, 0x6f,
  0x62, 0x65, 0x2e, 0x63, 0x6f, 0x6d, 0x2f, 0x78, 0x61, 0x70, 0x2f, 0x31, 0x2e,
  0x30, 0x2f,
]);

// Binary signature for Adobe ExtendedXMP APP1 header
const XMP_EXT_APP1_MAGIC = new Uint8Array([
  0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0x2f, 0x6e, 0x73, 0x2e, 0x61, 0x64, 0x6f,
  0x62, 0x65, 0x2e, 0x63, 0x6f, 0x6d, 0x2f, 0x78, 0x6d, 0x70, 0x2f, 0x65, 0x78,
  0x74, 0x65, 0x6e, 0x73, 0x69, 0x6f, 0x6e, 0x2f,
]);

// Binary signature for ICC_PROFILE\0 in JPEG APP2
const ICC_PROFILE_MAGIC = new Uint8Array([
  0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0x00,
]);

// Binary signature for Exif\0\0 in JPEG APP1 / WebP EXIF / HEIC
const EXIF_HEADER_MAGIC = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);

// Binary signature for Adobe APP14 color transform marker ("Adobe")
const ADOBE_APP14_MAGIC = new Uint8Array([0x41, 0x64, 0x6f, 0x62, 0x65]);

type TiffValue = string | number | number[] | null;

interface TiffParseResult {
  endian: string;
  ifd0: Record<string, TiffValue>;
  exif: Record<string, TiffValue>;
  gps: GpsMetadata | null;
  rawTags: RawTag[];
}

interface TextChunk {
  key: string;
  value: string;
}

interface ContainerParseResult {
  width: number | null;
  height: number | null;
  tiffBytes: Uint8Array | null;
  orientationOnlyValue: number | null;
  hasExif: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasApp12: boolean;
  hasNonColorApp14: boolean;
  hasNonIccApp2: boolean;
  hasOtherAppMetadata: boolean;
  otherAppLabels: string[];
  hasCom: boolean;
  hasTrailingData: boolean;
  trailingByteCount: number;
  isTruncated: boolean;
  hasValidStructure: boolean;
  hasIccProfile: boolean;
  comments: string[];
  textChunks: TextChunk[];
  segments: SegmentInfo[];
}

function u16(bytes: Uint8Array, off: number, le: boolean): number {
  if (off < 0 || off + 2 > bytes.length) return 0;
  return le
    ? bytes[off] | (bytes[off + 1] << 8)
    : (bytes[off] << 8) | bytes[off + 1];
}

function u32(bytes: Uint8Array, off: number, le: boolean): number {
  if (off < 0 || off + 4 > bytes.length) return 0;
  if (le) {
    return (
      (bytes[off] |
        (bytes[off + 1] << 8) |
        (bytes[off + 2] << 16) |
        (bytes[off + 3] << 24)) >>>
      0
    );
  }
  return (
    ((bytes[off] << 24) |
      (bytes[off + 1] << 16) |
      (bytes[off + 2] << 8) |
      bytes[off + 3]) >>>
    0
  );
}

function u64BE(bytes: Uint8Array, off: number): number {
  if (off < 0 || off + 8 > bytes.length) return 0;
  const hi = u32(bytes, off, false);
  const lo = u32(bytes, off + 4, false);
  return hi * 4294967296 + lo;
}

function readUintBE(bytes: Uint8Array, off: number, size: number): number {
  if (size === 0) return 0;
  if (size === 4) return u32(bytes, off, false);
  if (size === 8) return u64BE(bytes, off);
  let val = 0;
  for (let i = 0; i < size && off + i < bytes.length; i++) {
    val = val * 256 + bytes[off + i];
  }
  return val;
}

function i32(bytes: Uint8Array, off: number, le: boolean): number {
  return u32(bytes, off, le) | 0;
}

function readFourCc(bytes: Uint8Array, offset: number): string {
  if (offset < 0 || offset + 4 > bytes.length) return "";
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readAscii(bytes: Uint8Array, start: number, len: number): string {
  const end = Math.min(bytes.length, start + len);
  let out = "";
  for (let i = start; i < end; i++) {
    const c = bytes[i];
    if (c === 0) break;
    if (c >= 32 && c <= 126) out += String.fromCharCode(c);
    else if (c === 9 || c === 10 || c === 13) out += " ";
  }
  return out.trim();
}

function readUtf8(bytes: Uint8Array, start: number, len: number): string {
  const slice = bytes.subarray(start, Math.min(bytes.length, start + len));
  try {
    return new TextDecoder("utf-8", { fatal: false })
      .decode(slice)
      .replace(/\0+$/g, "")
      .trim();
  } catch {
    return readAscii(bytes, start, len);
  }
}

function matchAscii(bytes: Uint8Array, offset: number, str: string): boolean {
  if (offset < 0 || offset + str.length > bytes.length) return false;
  for (let i = 0; i < str.length; i++) {
    if (bytes[offset + i] !== str.charCodeAt(i)) return false;
  }
  return true;
}

function matchBytes(
  bytes: Uint8Array,
  offset: number,
  pattern: Uint8Array,
): boolean {
  if (offset < 0 || offset + pattern.length > bytes.length) return false;
  for (let i = 0; i < pattern.length; i++) {
    if (bytes[offset + i] !== pattern[i]) return false;
  }
  return true;
}

function isTiffHeaderAt(bytes: Uint8Array, offset: number): boolean {
  if (offset < 0 || offset + 8 > bytes.length) return false;
  return (
    (bytes[offset] === 0x49 &&
      bytes[offset + 1] === 0x49 &&
      bytes[offset + 2] === 0x2a &&
      bytes[offset + 3] === 0x00) ||
    (bytes[offset] === 0x4d &&
      bytes[offset + 1] === 0x4d &&
      bytes[offset + 2] === 0x00 &&
      bytes[offset + 3] === 0x2a)
  );
}

function isJfifApp0Payload(
  bytes: Uint8Array,
  dataStart: number,
  dataLen: number,
): boolean {
  return (
    dataLen >= JFIF_APP0_MAGIC.length &&
    matchBytes(bytes, dataStart, JFIF_APP0_MAGIC)
  );
}

function isIccApp2Payload(
  bytes: Uint8Array,
  dataStart: number,
  dataLen: number,
): boolean {
  return (
    dataLen >= ICC_PROFILE_MAGIC.length &&
    matchBytes(bytes, dataStart, ICC_PROFILE_MAGIC)
  );
}

function isAdobeColorApp14Payload(
  bytes: Uint8Array,
  dataStart: number,
  dataLen: number,
): boolean {
  // Standard Adobe APP14 color transform marker is strictly 12 bytes starting with "Adobe"
  return dataLen === 12 && matchBytes(bytes, dataStart, ADOBE_APP14_MAGIC);
}

function isSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

/**
 * Checks whether a TIFF block is strictly a minimal 1-tag Orientation-only EXIF block
 * (tag 0x0112 SHORT count=1 value in 2..8, next IFD = 0, exact 26-byte payload with zero hidden bytes).
 */
function parseOrientationOnlyExifTiff(tiff: Uint8Array): number | null {
  if (tiff.length !== 26) return null;
  let le: boolean;
  if (tiff[0] === 0x49 && tiff[1] === 0x49) le = true;
  else if (tiff[0] === 0x4d && tiff[1] === 0x4d) le = false;
  else return null;

  if (u16(tiff, 2, le) !== 42) return null;
  if (u32(tiff, 4, le) !== 8) return null;
  if (u16(tiff, 8, le) !== 1) return null;

  const tag = u16(tiff, 10, le);
  const type = u16(tiff, 12, le);
  const count = u32(tiff, 14, le);
  const value = u16(tiff, 18, le);
  const trailingPad = u16(tiff, 20, le);
  const nextIfd = u32(tiff, 22, le);

  if (
    tag !== 0x0112 ||
    type !== 3 ||
    count !== 1 ||
    value < 2 ||
    value > 8 ||
    trailingPad !== 0 ||
    nextIfd !== 0
  ) {
    return null;
  }
  return value;
}

/**
 * Builds a minimal 36-byte APP1 EXIF segment containing ONLY IFD0 tag 0x0112 (Orientation, 2..8).
 * Zero camera, GPS, date, serial, lens, software, or thumbnail data.
 */
function buildMinimalOrientationApp1(orientation: number): Uint8Array {
  const seg = new Uint8Array(36);
  // JPEG APP1 marker + 2-byte big-endian length (34 = 2 + 6 + 26)
  seg[0] = 0xff;
  seg[1] = 0xe1;
  seg[2] = 0x00;
  seg[3] = 0x22;
  // "Exif\0\0"
  seg.set(EXIF_HEADER_MAGIC, 4);
  // Little-endian TIFF header ("II", 42, IFD0 offset = 8)
  seg[10] = 0x49;
  seg[11] = 0x49;
  seg[12] = 0x2a;
  seg[13] = 0x00;
  seg[14] = 0x08;
  seg[15] = 0x00;
  seg[16] = 0x00;
  seg[17] = 0x00;
  // IFD0 entry count = 1
  seg[18] = 0x01;
  seg[19] = 0x00;
  // Entry: Tag 0x0112 (Orientation), Type 3 (SHORT), Count 1, Value = orientation
  seg[20] = 0x12;
  seg[21] = 0x01;
  seg[22] = 0x03;
  seg[23] = 0x00;
  seg[24] = 0x01;
  seg[25] = 0x00;
  seg[26] = 0x00;
  seg[27] = 0x00;
  seg[28] = orientation & 0xff;
  seg[29] = 0x00;
  seg[30] = 0x00;
  seg[31] = 0x00;
  // Next IFD offset = 0
  seg[32] = 0x00;
  seg[33] = 0x00;
  seg[34] = 0x00;
  seg[35] = 0x00;
  return seg;
}

/**
 * Walks an entropy-coded JPEG scan starting immediately after an SOS header.
 * Properly skips byte-stuffed 0xFF 0x00 sequences and restart markers (RST0..RST7).
 * Stops at the start of the next non-RST marker (such as another SOS, DHT, COM, APPn, or EOI).
 */
function advancePastEntropyScan(
  bytes: Uint8Array,
  ecsStart: number,
): { nextOffset: number; truncated: boolean } {
  let p = ecsStart;
  while (p < bytes.length) {
    if (bytes[p] !== 0xff) {
      p++;
      continue;
    }
    const markerStart = p;
    if (p + 1 >= bytes.length) {
      return { nextOffset: bytes.length, truncated: true };
    }
    if (bytes[p + 1] === 0x00) {
      // Byte-stuffed literal 0xFF inside entropy-coded data
      p += 2;
      continue;
    }
    let next = p + 1;
    while (next < bytes.length && bytes[next] === 0xff) next++;
    if (next >= bytes.length) {
      return { nextOffset: bytes.length, truncated: true };
    }
    const marker = bytes[next];
    if (marker === 0x00) {
      p = next + 1;
      continue;
    }
    if (marker >= 0xd0 && marker <= 0xd7) {
      // Restart marker (RST0..RST7) inside entropy-coded scan
      p = next + 1;
      continue;
    }
    return { nextOffset: markerStart, truncated: false };
  }
  return { nextOffset: bytes.length, truncated: true };
}

export function formatBytes(n: number): string {
  const num = Number(n) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function formatExposure(val: TiffValue): string {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return "";
  if (val >= 1) return `${Math.round(val * 10) / 10} s`;
  const denom = Math.round(1 / val);
  if (denom >= 2) return `1/${denom} s`;
  return `${val.toFixed(3)} s`;
}

function formatAperture(val: TiffValue): string {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return "";
  const rounded = Math.round(val * 10) / 10;
  return `f/${rounded}`;
}

function formatFocal(mm: TiffValue, mm35: TiffValue): string {
  const parts: string[] = [];
  const hasMm = typeof mm === "number" && Number.isFinite(mm) && mm > 0;
  const hasMm35 = typeof mm35 === "number" && Number.isFinite(mm35) && mm35 > 0;
  if (hasMm) {
    parts.push(`${Math.round(mm * 10) / 10} mm`);
  }
  if (hasMm35) {
    if (!hasMm || Math.round(mm) !== Math.round(mm35)) {
      parts.push(`${Math.round(mm35)} mm (35mm eq.)`);
    }
  }
  return parts.join(" / ");
}

export function formatDms(decimal: number, isLat: boolean): string {
  if (!Number.isFinite(decimal)) return "";
  const dir = isLat ? (decimal >= 0 ? "N" : "S") : decimal >= 0 ? "E" : "W";
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${deg}\u00B0 ${min}' ${sec.toFixed(1)}" ${dir}`;
}

function formatExifDate(raw: string, offsetStr: string): string {
  if (!raw) return "";
  const m = String(raw).match(
    /^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/,
  );
  if (!m) return String(raw);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const monthIdx = parseInt(m[2], 10) - 1;
  const monthName = months[monthIdx] || m[2];
  const day = parseInt(m[3], 10);
  let out = `${monthName} ${day}, ${m[1]} at ${m[4]}:${m[5]}:${m[6]}`;
  if (offsetStr) out += ` (${offsetStr})`;
  return out;
}

function readTiffValue(
  tiff: Uint8Array,
  type: number,
  count: number,
  valueFieldOffset: number,
  le: boolean,
): TiffValue {
  const typeSizes: Record<number, number> = {
    1: 1,
    2: 1,
    3: 2,
    4: 4,
    5: 8,
    6: 1,
    7: 1,
    8: 2,
    9: 4,
    10: 8,
    11: 4,
    12: 8,
  };
  const unitSize = typeSizes[type];
  if (!unitSize || count <= 0 || count > 65536) return null;
  const totalBytes = unitSize * count;
  const dataOffset =
    totalBytes <= 4 ? valueFieldOffset : u32(tiff, valueFieldOffset, le);
  if (dataOffset < 0 || dataOffset + totalBytes > tiff.length) return null;

  if (type === 2) {
    return readAscii(tiff, dataOffset, totalBytes);
  }
  if (type === 7) {
    if (count <= 16) {
      const asciiTry = readAscii(tiff, dataOffset, count);
      if (asciiTry && /^[\x20-\x7e]+$/.test(asciiTry)) return asciiTry;
    }
    const arr7: number[] = [];
    for (let b = 0; b < Math.min(count, 16); b++)
      arr7.push(tiff[dataOffset + b]);
    return arr7;
  }
  if (type === 1) {
    if (count === 1) return tiff[dataOffset];
    const arr1: number[] = [];
    for (let i1 = 0; i1 < Math.min(count, 32); i1++)
      arr1.push(tiff[dataOffset + i1]);
    return arr1;
  }
  if (type === 3) {
    if (count === 1) return u16(tiff, dataOffset, le);
    const arr3: number[] = [];
    for (let i3 = 0; i3 < Math.min(count, 16); i3++)
      arr3.push(u16(tiff, dataOffset + i3 * 2, le));
    return arr3;
  }
  if (type === 4) {
    if (count === 1) return u32(tiff, dataOffset, le);
    const arr4: number[] = [];
    for (let i4 = 0; i4 < Math.min(count, 16); i4++)
      arr4.push(u32(tiff, dataOffset + i4 * 4, le));
    return arr4;
  }
  if (type === 9) {
    if (count === 1) return i32(tiff, dataOffset, le);
    const arr9: number[] = [];
    for (let i9 = 0; i9 < Math.min(count, 16); i9++)
      arr9.push(i32(tiff, dataOffset + i9 * 4, le));
    return arr9;
  }
  if (type === 5 || type === 10) {
    const signed = type === 10;
    const readRat = (off: number): number => {
      const num = signed ? i32(tiff, off, le) : u32(tiff, off, le);
      const den = signed ? i32(tiff, off + 4, le) : u32(tiff, off + 4, le);
      if (den === 0) return 0;
      return num / den;
    };
    if (count === 1) return readRat(dataOffset);
    const arrR: number[] = [];
    for (let ir = 0; ir < Math.min(count, 16); ir++)
      arrR.push(readRat(dataOffset + ir * 8));
    return arrR;
  }
  return null;
}

function parseIfd(
  tiff: Uint8Array,
  ifdOffset: number,
  le: boolean,
  tagMap: Record<number, string>,
  sectionName: string,
  rawList: RawTag[],
): Record<string, TiffValue> {
  const out: Record<string, TiffValue> = {};
  if (ifdOffset <= 0 || ifdOffset + 2 > tiff.length) return out;
  let count = u16(tiff, ifdOffset, le);
  if (count > 512) count = 512;
  for (let i = 0; i < count; i++) {
    const entryOff = ifdOffset + 2 + i * 12;
    if (entryOff + 12 > tiff.length) break;
    const tag = u16(tiff, entryOff, le);
    const type = u16(tiff, entryOff + 2, le);
    const valCount = u32(tiff, entryOff + 4, le);
    const value = readTiffValue(tiff, type, valCount, entryOff + 8, le);
    const name =
      tagMap[tag] || `Tag_0x${tag.toString(16).toUpperCase().padStart(4, "0")}`;
    out[name] = value;
    if (value !== null && tag !== 0x8769 && tag !== 0x8825) {
      const displayVal = Array.isArray(value)
        ? value
            .map((v) =>
              typeof v === "number"
                ? String(Math.round(v * 10000) / 10000)
                : String(v),
            )
            .join(", ")
        : typeof value === "number"
          ? String(Math.round(value * 10000) / 10000)
          : String(value);
      rawList.push({
        group: sectionName,
        tagHex: `0x${tag.toString(16).toUpperCase().padStart(4, "0")}`,
        name,
        value: displayVal,
      });
    }
  }
  return out;
}

export function parseTiffBlock(tiff: Uint8Array): TiffParseResult | null {
  if (!tiff || tiff.length < 8) return null;
  let le: boolean;
  if (tiff[0] === 0x49 && tiff[1] === 0x49) le = true;
  else if (tiff[0] === 0x4d && tiff[1] === 0x4d) le = false;
  else return null;

  if (u16(tiff, 2, le) !== 42) return null;
  const ifd0Offset = u32(tiff, 4, le);
  const rawTags: RawTag[] = [];
  const ifd0 = parseIfd(tiff, ifd0Offset, le, TAG_NAMES_IFD0, "IFD0", rawTags);
  let exif: Record<string, TiffValue> = {};
  let gps: Record<string, TiffValue> = {};

  if (typeof ifd0.ExifIFDPointer === "number" && ifd0.ExifIFDPointer > 0) {
    exif = parseIfd(
      tiff,
      ifd0.ExifIFDPointer,
      le,
      TAG_NAMES_EXIF,
      "ExifIFD",
      rawTags,
    );
  }
  if (
    typeof ifd0.GPSInfoIFDPointer === "number" &&
    ifd0.GPSInfoIFDPointer > 0
  ) {
    gps = parseIfd(
      tiff,
      ifd0.GPSInfoIFDPointer,
      le,
      TAG_NAMES_GPS,
      "GPS",
      rawTags,
    );
  }

  let gpsResult: GpsMetadata | null = null;
  if (
    Array.isArray(gps.GPSLatitude) &&
    gps.GPSLatitude.length >= 3 &&
    Array.isArray(gps.GPSLongitude) &&
    gps.GPSLongitude.length >= 3
  ) {
    let lat =
      gps.GPSLatitude[0] + gps.GPSLatitude[1] / 60 + gps.GPSLatitude[2] / 3600;
    let lon =
      gps.GPSLongitude[0] +
      gps.GPSLongitude[1] / 60 +
      gps.GPSLongitude[2] / 3600;
    if (String(gps.GPSLatitudeRef || "N").toUpperCase() === "S")
      lat = -Math.abs(lat);
    if (String(gps.GPSLongitudeRef || "E").toUpperCase() === "W")
      lon = -Math.abs(lon);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lon) &&
      (Math.abs(lat) > 0.0001 || Math.abs(lon) > 0.0001)
    ) {
      let alt: number | null = null;
      if (
        typeof gps.GPSAltitude === "number" &&
        Number.isFinite(gps.GPSAltitude)
      ) {
        const altSign = gps.GPSAltitudeRef === 1 ? -1 : 1;
        alt = Math.round(gps.GPSAltitude * altSign * 10) / 10;
      }
      const fixedLat = Number(lat.toFixed(6));
      const fixedLon = Number(lon.toFixed(6));
      gpsResult = {
        latitude: fixedLat,
        longitude: fixedLon,
        decimalFormatted: `${fixedLat.toFixed(6)}, ${fixedLon.toFixed(6)}`,
        dms: `${formatDms(lat, true)}, ${formatDms(lon, false)}`,
        altitudeMeters: alt,
        dateStamp: typeof gps.GPSDateStamp === "string" ? gps.GPSDateStamp : "",
      };
    }
  }

  return {
    endian: le ? "Little-endian (II)" : "Big-endian (MM)",
    ifd0,
    exif,
    gps: gpsResult,
    rawTags,
  };
}

export function detectFormat(
  bytes: Uint8Array,
  fileName?: string,
): ImageFormat {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8)
    return "JPEG";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "PNG";
  }
  if (
    bytes.length >= 12 &&
    matchAscii(bytes, 0, "RIFF") &&
    matchAscii(bytes, 8, "WEBP")
  ) {
    return "WebP";
  }
  if (bytes.length >= 12 && matchAscii(bytes, 4, "ftyp")) {
    const brand = readAscii(bytes, 8, 4).toLowerCase();
    if (/^(heic|heix|hevc|hevx|mif1|msf1)$/.test(brand)) return "HEIC";
    if (/^(avif|avis)$/.test(brand)) return "AVIF";
  }
  const ext = String(fileName || "")
    .split(".")
    .pop()
    ?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "JPEG";
  if (ext === "png") return "PNG";
  if (ext === "webp") return "WebP";
  if (ext === "heic" || ext === "heif") return "HEIC";
  if (ext === "avif") return "AVIF";
  return "Unknown";
}

function emptyContainer(): ContainerParseResult {
  return {
    width: null,
    height: null,
    tiffBytes: null,
    orientationOnlyValue: null,
    hasExif: false,
    hasXmp: false,
    hasIptc: false,
    hasApp12: false,
    hasNonColorApp14: false,
    hasNonIccApp2: false,
    hasOtherAppMetadata: false,
    otherAppLabels: [],
    hasCom: false,
    hasTrailingData: false,
    trailingByteCount: 0,
    isTruncated: false,
    hasValidStructure: true,
    hasIccProfile: false,
    comments: [],
    textChunks: [],
    segments: [],
  };
}

function describeNonAllowlistedMarker(marker: number): {
  segName: string;
  shortLabel: string;
} {
  if (marker >= 0xe0 && marker <= 0xef) {
    const appNum = marker - 0xe0;
    if (marker === 0xe6) {
      return { segName: "APP6 (GoPro / Vendor Metadata)", shortLabel: "APP6" };
    }
    if (marker === 0xeb) {
      return { segName: "APP11 (C2PA / JUMBF Metadata)", shortLabel: "APP11" };
    }
    return {
      segName: `APP${appNum} (Metadata)`,
      shortLabel: `APP${appNum}`,
    };
  }
  const hex = `0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}`;
  return { segName: `${hex} (Non-Allowlisted)`, shortLabel: hex };
}

function parseJpegStructure(bytes: Uint8Array): ContainerParseResult {
  const result = emptyContainer();
  result.hasValidStructure = false;
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    result.isTruncated = true;
    return result;
  }

  let offset = 2;
  let hasSos = false;
  let hasEoi = false;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      result.isTruncated = true;
      break;
    }
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) {
      result.isTruncated = true;
      break;
    }
    const marker = bytes[offset++];

    if (marker === 0xd9) {
      hasEoi = true;
      result.segments.push({
        marker: 0xd9,
        name: "EOI",
        offset: markerStart,
        length: offset - markerStart,
        isMetadata: false,
        preservedOnScrub: true,
      });
      if (offset < bytes.length) {
        const trailingLen = bytes.length - offset;
        result.hasTrailingData = true;
        result.trailingByteCount = trailingLen;
        result.segments.push({
          marker: 0,
          name: "Trailing Data After EOI",
          offset,
          length: trailingLen,
          isMetadata: true,
          preservedOnScrub: false,
        });
      }
      break;
    }

    if (marker === 0xda) {
      if (offset + 2 > bytes.length) {
        result.isTruncated = true;
        break;
      }
      const sosHeaderLen = (bytes[offset] << 8) | bytes[offset + 1];
      if (sosHeaderLen < 2 || offset + sosHeaderLen > bytes.length) {
        result.isTruncated = true;
        break;
      }
      const ecsStart = offset + sosHeaderLen;
      const scan = advancePastEntropyScan(bytes, ecsStart);
      if (scan.truncated) {
        result.isTruncated = true;
        break;
      }
      hasSos = true;
      result.segments.push({
        marker: 0xda,
        name: "SOS (Image Stream)",
        offset: markerStart,
        length: scan.nextOffset - markerStart,
        isMetadata: false,
        preservedOnScrub: true,
      });
      offset = scan.nextOffset;
      continue;
    }

    // Standalone restart markers (RST0..RST7)
    if (marker >= 0xd0 && marker <= 0xd7) {
      result.segments.push({
        marker,
        name: `RST${marker - 0xd0}`,
        offset: markerStart,
        length: offset - markerStart,
        isMetadata: false,
        preservedOnScrub: true,
      });
      continue;
    }

    // Standalone TEM marker (0x01) - non-allowlisted
    if (marker === 0x01) {
      result.hasOtherAppMetadata = true;
      if (!result.otherAppLabels.includes("TEM"))
        result.otherAppLabels.push("TEM");
      result.segments.push({
        marker,
        name: "TEM (Non-Allowlisted)",
        offset: markerStart,
        length: offset - markerStart,
        isMetadata: true,
        preservedOnScrub: false,
      });
      continue;
    }

    if (offset + 2 > bytes.length) {
      result.isTruncated = true;
      break;
    }
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) {
      result.isTruncated = true;
      break;
    }

    const dataStart = offset + 2;
    const dataLen = segLen - 2;
    const segEnd = offset + segLen;
    let segName = `0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}`;
    let isMetadata = true;
    let preservedOnScrub = false;

    if (marker === 0xe0) {
      if (isJfifApp0Payload(bytes, dataStart, dataLen)) {
        segName = "APP0 (JFIF)";
        isMetadata = false;
        preservedOnScrub = true;
      } else {
        segName = "APP0 (Non-JFIF Metadata)";
        result.hasOtherAppMetadata = true;
        if (!result.otherAppLabels.includes("APP0"))
          result.otherAppLabels.push("APP0");
      }
    } else if (marker === 0xe1) {
      if (dataLen >= 6 && matchBytes(bytes, dataStart, EXIF_HEADER_MAGIC)) {
        const tiffSlice = bytes.subarray(dataStart + 6, dataStart + dataLen);
        const orientOnly = parseOrientationOnlyExifTiff(tiffSlice);
        if (orientOnly !== null) {
          segName = "APP1 (Orientation Only)";
          isMetadata = false;
          preservedOnScrub = true;
          if (result.orientationOnlyValue === null) {
            result.orientationOnlyValue = orientOnly;
          }
        } else {
          segName = "APP1 (EXIF)";
          result.hasExif = true;
          if (!result.tiffBytes) {
            result.tiffBytes = tiffSlice;
          }
        }
      } else if (
        (dataLen >= XMP_APP1_MAGIC.length &&
          matchBytes(bytes, dataStart, XMP_APP1_MAGIC)) ||
        (dataLen >= XMP_EXT_APP1_MAGIC.length &&
          matchBytes(bytes, dataStart, XMP_EXT_APP1_MAGIC))
      ) {
        segName = "APP1 (XMP)";
        result.hasXmp = true;
      } else {
        segName = "APP1 (Metadata)";
        result.hasExif = true;
      }
    } else if (marker === 0xe2) {
      if (isIccApp2Payload(bytes, dataStart, dataLen)) {
        segName = "APP2 (ICC Color Profile)";
        result.hasIccProfile = true;
        isMetadata = false;
        preservedOnScrub = true;
      } else {
        segName = "APP2 (Non-ICC Metadata)";
        result.hasNonIccApp2 = true;
      }
    } else if (marker === 0xec) {
      segName = "APP12 (Picture Info)";
      result.hasApp12 = true;
    } else if (marker === 0xed) {
      segName = "APP13 (IPTC)";
      result.hasIptc = true;
    } else if (marker === 0xee) {
      if (isAdobeColorApp14Payload(bytes, dataStart, dataLen)) {
        segName = "APP14 (Adobe Color)";
        isMetadata = false;
        preservedOnScrub = true;
      } else {
        segName = "APP14 (Non-Color Metadata)";
        result.hasNonColorApp14 = true;
      }
    } else if (marker === 0xfe) {
      segName = "COM (Comment)";
      result.hasCom = true;
      const comTxt = readUtf8(bytes, dataStart, dataLen);
      if (comTxt) result.comments.push(comTxt);
    } else if (isSofMarker(marker)) {
      segName = `SOF${marker - 0xc0}`;
      isMetadata = false;
      preservedOnScrub = true;
      if (dataLen >= 5 && !result.width) {
        result.height = (bytes[dataStart + 1] << 8) | bytes[dataStart + 2];
        result.width = (bytes[dataStart + 3] << 8) | bytes[dataStart + 4];
      }
    } else if (marker === 0xdb) {
      segName = "DQT (Quantization)";
      isMetadata = false;
      preservedOnScrub = true;
    } else if (marker === 0xc4) {
      segName = "DHT (Huffman)";
      isMetadata = false;
      preservedOnScrub = true;
    } else if (marker === 0xdd) {
      segName = "DRI (Restart Interval)";
      isMetadata = false;
      preservedOnScrub = true;
    } else if (marker === 0xcc) {
      segName = "DAC (Arithmetic Coding)";
      isMetadata = false;
      preservedOnScrub = true;
    } else {
      // Explicit allowlist: ALL other APPn (including APP6 GoPro GPS5 & APP11 C2PA/JUMBF) and unknown markers are treated as metadata and stripped
      const info = describeNonAllowlistedMarker(marker);
      segName = info.segName;
      result.hasOtherAppMetadata = true;
      if (!result.otherAppLabels.includes(info.shortLabel)) {
        result.otherAppLabels.push(info.shortLabel);
      }
    }

    result.segments.push({
      marker,
      name: segName,
      offset: markerStart,
      length: segEnd - markerStart,
      isMetadata,
      preservedOnScrub,
    });
    offset = segEnd;
  }

  result.hasValidStructure = !result.isTruncated && hasSos && hasEoi;
  if (!result.hasValidStructure) {
    result.isTruncated = true;
  }
  return result;
}

function parsePngStructure(bytes: Uint8Array): ContainerParseResult {
  const result = emptyContainer();
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const len = u32(bytes, offset, false);
    const type = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    if (dataStart + len + 4 > bytes.length) break;

    if (type === "IHDR" && len >= 8) {
      result.width = u32(bytes, dataStart, false);
      result.height = u32(bytes, dataStart + 4, false);
    } else if (type === "iCCP") {
      result.hasIccProfile = true;
      result.segments.push({
        marker: 0,
        name: "PNG iCCP (ICC Color Profile)",
        offset,
        length: len + 12,
        isMetadata: false,
        preservedOnScrub: true,
      });
    } else if (type === "eXIf" && len >= 8) {
      result.hasExif = true;
      if (matchBytes(bytes, dataStart, EXIF_HEADER_MAGIC)) {
        result.tiffBytes = bytes.subarray(dataStart + 6, dataStart + len);
      } else {
        result.tiffBytes = bytes.subarray(dataStart, dataStart + len);
      }
      result.segments.push({
        marker: 0,
        name: "PNG eXIf (EXIF)",
        offset,
        length: len + 12,
        isMetadata: true,
        preservedOnScrub: false,
      });
    } else if (type === "tEXt" || type === "iTXt") {
      if (type === "tEXt") {
        let keyEnd = dataStart;
        while (keyEnd < dataStart + len && bytes[keyEnd] !== 0) keyEnd++;
        const key = readAscii(bytes, dataStart, keyEnd - dataStart);
        const value = readUtf8(
          bytes,
          keyEnd + 1,
          dataStart + len - (keyEnd + 1),
        );
        if (key) {
          result.textChunks.push({ key, value: value.slice(0, 200) });
          if (/xmp/i.test(key)) result.hasXmp = true;
          result.segments.push({
            marker: 0,
            name: `PNG tEXt (${key})`,
            offset,
            length: len + 12,
            isMetadata: true,
            preservedOnScrub: false,
          });
        }
      } else {
        let keyEnd = dataStart;
        while (keyEnd < dataStart + len && bytes[keyEnd] !== 0) keyEnd++;
        const key = readAscii(bytes, dataStart, keyEnd - dataStart) || "iTXt";
        // iTXt fields after keyword\0: compressionFlag(1), compressionMethod(1), languageTag\0, translatedKeyword\0, text
        let cursor = keyEnd + 3;
        while (cursor < dataStart + len && bytes[cursor] !== 0) cursor++;
        cursor++;
        while (cursor < dataStart + len && bytes[cursor] !== 0) cursor++;
        cursor++;
        const value =
          cursor < dataStart + len
            ? readUtf8(bytes, cursor, Math.min(dataStart + len - cursor, 512))
            : readUtf8(bytes, dataStart, Math.min(len, 512));
        if (/xmp/i.test(key) || /xmp/i.test(value)) result.hasXmp = true;
        result.textChunks.push({ key, value: value.slice(0, 200) });
        result.segments.push({
          marker: 0,
          name: `PNG iTXt (${key})`,
          offset,
          length: len + 12,
          isMetadata: true,
          preservedOnScrub: false,
        });
      }
    } else if (type === "IEND") {
      break;
    }
    offset = dataStart + len + 4;
  }
  return result;
}

function parseWebpStructure(bytes: Uint8Array): ContainerParseResult {
  const result = emptyContainer();
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const fourcc = readFourCc(bytes, offset);
    const size = u32(bytes, offset + 4, true);
    const dataStart = offset + 8;
    if (dataStart + size > bytes.length) break;

    if (fourcc === "VP8X" && size >= 10) {
      result.width =
        1 +
        (bytes[dataStart + 4] |
          (bytes[dataStart + 5] << 8) |
          (bytes[dataStart + 6] << 16));
      result.height =
        1 +
        (bytes[dataStart + 7] |
          (bytes[dataStart + 8] << 8) |
          (bytes[dataStart + 9] << 16));
    } else if (
      fourcc === "VP8 " &&
      size >= 10 &&
      bytes[dataStart + 3] === 0x9d &&
      bytes[dataStart + 4] === 0x01 &&
      bytes[dataStart + 5] === 0x2a
    ) {
      result.width = u16(bytes, dataStart + 6, true) & 0x3fff;
      result.height = u16(bytes, dataStart + 8, true) & 0x3fff;
    } else if (fourcc === "VP8L" && size >= 5 && bytes[dataStart] === 0x2f) {
      const bits = u32(bytes, dataStart + 1, true);
      result.width = (bits & 0x3fff) + 1;
      result.height = ((bits >> 14) & 0x3fff) + 1;
    } else if (fourcc === "ICCP") {
      result.hasIccProfile = true;
      result.segments.push({
        marker: 0,
        name: "WebP ICCP (ICC Color Profile)",
        offset,
        length: size + 8,
        isMetadata: false,
        preservedOnScrub: true,
      });
    } else if (fourcc === "EXIF" && size >= 8) {
      result.hasExif = true;
      if (matchBytes(bytes, dataStart, EXIF_HEADER_MAGIC)) {
        result.tiffBytes = bytes.subarray(dataStart + 6, dataStart + size);
      } else {
        result.tiffBytes = bytes.subarray(dataStart, dataStart + size);
      }
      result.segments.push({
        marker: 0,
        name: "WebP EXIF",
        offset,
        length: size + 8,
        isMetadata: true,
        preservedOnScrub: false,
      });
    } else if (fourcc === "XMP ") {
      result.hasXmp = true;
      result.segments.push({
        marker: 0,
        name: "WebP XMP",
        offset,
        length: size + 8,
        isMetadata: true,
        preservedOnScrub: false,
      });
    }
    offset = dataStart + size + (size % 2);
  }
  return result;
}

interface IsoBoxHeader {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

function readIsoBoxHeader(
  bytes: Uint8Array,
  offset: number,
  limit: number,
): IsoBoxHeader | null {
  if (offset < 0 || offset + 8 > limit) return null;
  const size32 = u32(bytes, offset, false);
  const type = readFourCc(bytes, offset + 4);
  let headerSize = 8;
  let boxSize = size32;

  if (size32 === 1) {
    if (offset + 16 > limit) return null;
    boxSize = u64BE(bytes, offset + 8);
    headerSize = 16;
  } else if (size32 === 0) {
    boxSize = limit - offset;
  }

  if (boxSize < headerSize || offset + boxSize > limit) return null;
  return {
    type,
    start: offset,
    headerSize,
    end: offset + boxSize,
  };
}

interface IlocItemLocation {
  constructionMethod: number;
  extents: Array<{ offset: number; length: number }>;
}

/**
 * Extracts TIFF bytes from an ISO/IEC 23008-12 Exif item data block.
 * Per ISO 23008-12 Section A.2.1, an Exif item begins with a 4-byte big-endian
 * exif_tiff_header_offset pointing directly to II*\0 or MM\0* (with or without
 * a JPEG "Exif\0\0" prefix or optional padding).
 */
function extractIsobmffExifTiff(itemBytes: Uint8Array): Uint8Array | null {
  if (itemBytes.length >= 12) {
    const tiffHeaderOffset = u32(itemBytes, 0, false);
    const tiffStart = 4 + tiffHeaderOffset;
    if (
      tiffStart >= 4 &&
      tiffStart + 8 <= itemBytes.length &&
      isTiffHeaderAt(itemBytes, tiffStart)
    ) {
      return itemBytes.subarray(tiffStart);
    }
  }
  // Secondary tolerance for raw TIFF or Exif\0\0 without 4-byte offset
  if (
    itemBytes.length >= 14 &&
    matchBytes(itemBytes, 0, EXIF_HEADER_MAGIC) &&
    isTiffHeaderAt(itemBytes, 6)
  ) {
    return itemBytes.subarray(6);
  }
  if (itemBytes.length >= 8 && isTiffHeaderAt(itemBytes, 0)) {
    return itemBytes;
  }
  return null;
}

function parseHeicStructure(
  bytes: Uint8Array,
  format: "HEIC" | "AVIF" = "HEIC",
): ContainerParseResult {
  const result = emptyContainer();
  const labelPrefix = format === "AVIF" ? "AVIF" : "HEIC";

  const exifItemIds = new Set<number>();
  const itemLocations = new Map<number, IlocItemLocation>();
  let idatDataStart: number | null = null;
  let idatDataEnd = 0;

  // Walk top-level ISOBMFF boxes to parse meta -> iinf, iloc, idat, iprp/ipco/ispe
  let topOffset = 0;
  while (topOffset + 8 <= bytes.length) {
    const box = readIsoBoxHeader(bytes, topOffset, bytes.length);
    if (!box) break;

    if (box.type === "meta") {
      // meta is a FullBox (4 bytes version + flags before child boxes)
      let childOff = box.start + box.headerSize + 4;
      while (childOff + 8 <= box.end) {
        const child = readIsoBoxHeader(bytes, childOff, box.end);
        if (!child) break;
        const payloadStart = child.start + child.headerSize;

        if (child.type === "idat") {
          idatDataStart = payloadStart;
          idatDataEnd = child.end;
        } else if (child.type === "iinf" && payloadStart + 6 <= child.end) {
          const iinfVersion = bytes[payloadStart];
          const entryCount =
            iinfVersion === 0
              ? u16(bytes, payloadStart + 4, false)
              : u32(bytes, payloadStart + 4, false);
          let infeOff = payloadStart + (iinfVersion === 0 ? 6 : 8);
          for (let e = 0; e < entryCount && infeOff + 8 <= child.end; e++) {
            const infe = readIsoBoxHeader(bytes, infeOff, child.end);
            if (!infe) break;
            if (infe.type === "infe") {
              const p = infe.start + infe.headerSize;
              if (p + 4 <= infe.end) {
                const ver = bytes[p];
                if (ver === 2 && p + 12 <= infe.end) {
                  const itemId = u16(bytes, p + 4, false);
                  const itemType = readFourCc(bytes, p + 8);
                  if (itemType === "Exif") {
                    exifItemIds.add(itemId);
                  } else if (itemType === "mime") {
                    const mimeInfo = readAscii(
                      bytes,
                      p + 12,
                      Math.min(128, infe.end - (p + 12)),
                    );
                    if (/rdf\+xml|xmp/i.test(mimeInfo)) {
                      result.hasXmp = true;
                    }
                  }
                } else if (ver === 3 && p + 14 <= infe.end) {
                  const itemId = u32(bytes, p + 4, false);
                  const itemType = readFourCc(bytes, p + 10);
                  if (itemType === "Exif") {
                    exifItemIds.add(itemId);
                  } else if (itemType === "mime") {
                    const mimeInfo = readAscii(
                      bytes,
                      p + 14,
                      Math.min(128, infe.end - (p + 14)),
                    );
                    if (/rdf\+xml|xmp/i.test(mimeInfo)) {
                      result.hasXmp = true;
                    }
                  }
                }
              }
            }
            infeOff = infe.end;
          }
        } else if (child.type === "iloc" && payloadStart + 8 <= child.end) {
          const version = bytes[payloadStart];
          const offsetSize = (bytes[payloadStart + 4] >> 4) & 0x0f;
          const lengthSize = bytes[payloadStart + 4] & 0x0f;
          const baseOffsetSize = (bytes[payloadStart + 5] >> 4) & 0x0f;
          const indexSize =
            version === 1 || version === 2 ? bytes[payloadStart + 5] & 0x0f : 0;

          let cursor = payloadStart + 6;
          let itemCount = 0;
          if (version < 2) {
            itemCount = u16(bytes, cursor, false);
            cursor += 2;
          } else {
            itemCount = u32(bytes, cursor, false);
            cursor += 4;
          }

          for (let i = 0; i < itemCount && cursor < child.end; i++) {
            let itemId = 0;
            if (version < 2) {
              if (cursor + 2 > child.end) break;
              itemId = u16(bytes, cursor, false);
              cursor += 2;
            } else {
              if (cursor + 4 > child.end) break;
              itemId = u32(bytes, cursor, false);
              cursor += 4;
            }

            let constructionMethod = 0;
            if (version === 1 || version === 2) {
              if (cursor + 2 > child.end) break;
              constructionMethod = u16(bytes, cursor, false) & 0x000f;
              cursor += 2;
            }

            // data_reference_index (2 bytes)
            if (cursor + 2 + baseOffsetSize + 2 > child.end) break;
            cursor += 2;
            const baseOffset = readUintBE(bytes, cursor, baseOffsetSize);
            cursor += baseOffsetSize;
            const extentCount = u16(bytes, cursor, false);
            cursor += 2;

            const extents: Array<{ offset: number; length: number }> = [];
            for (let x = 0; x < extentCount; x++) {
              const need = indexSize + offsetSize + lengthSize;
              if (cursor + need > child.end) break;
              cursor += indexSize;
              const extOffset = readUintBE(bytes, cursor, offsetSize);
              cursor += offsetSize;
              const extLength = readUintBE(bytes, cursor, lengthSize);
              cursor += lengthSize;
              extents.push({
                offset: baseOffset + extOffset,
                length: extLength,
              });
            }

            itemLocations.set(itemId, { constructionMethod, extents });
          }
        } else if (child.type === "iprp") {
          let iprpOff = payloadStart;
          while (iprpOff + 8 <= child.end) {
            const ipco = readIsoBoxHeader(bytes, iprpOff, child.end);
            if (!ipco) break;
            if (ipco.type === "ipco") {
              let propOff = ipco.start + ipco.headerSize;
              while (propOff + 8 <= ipco.end) {
                const prop = readIsoBoxHeader(bytes, propOff, ipco.end);
                if (!prop) break;
                if (
                  prop.type === "ispe" &&
                  prop.start + prop.headerSize + 12 <= prop.end
                ) {
                  const p = prop.start + prop.headerSize;
                  const w = u32(bytes, p + 4, false);
                  const h = u32(bytes, p + 8, false);
                  if (w > 0 && w < 30000 && h > 0 && h < 30000) {
                    if (
                      result.width === null ||
                      w * h > result.width * (result.height ?? 0)
                    ) {
                      result.width = w;
                      result.height = h;
                    }
                  }
                } else if (prop.type === "colr") {
                  const p = prop.start + prop.headerSize;
                  const colrType = readFourCc(bytes, p);
                  if (colrType === "rICC" || colrType === "prof") {
                    result.hasIccProfile = true;
                  }
                }
                propOff = prop.end;
              }
            }
            iprpOff = ipco.end;
          }
        }

        childOff = child.end;
      }
    }

    topOffset = box.end;
  }

  // Extract Exif item located via iinf + iloc (ISO/IEC 23008-12)
  for (const itemId of exifItemIds) {
    const loc = itemLocations.get(itemId);
    if (!loc || loc.extents.length === 0) continue;

    const chunks: Uint8Array[] = [];
    let firstOffset = 0;
    let totalLen = 0;
    let validExtents = true;

    for (let idx = 0; idx < loc.extents.length; idx++) {
      const ext = loc.extents[idx];
      let absOffset = ext.offset;
      if (loc.constructionMethod === 1) {
        if (idatDataStart === null) {
          validExtents = false;
          break;
        }
        absOffset = idatDataStart + ext.offset;
        if (absOffset < idatDataStart || absOffset + ext.length > idatDataEnd) {
          validExtents = false;
          break;
        }
      } else if (loc.constructionMethod !== 0) {
        validExtents = false;
        break;
      }

      if (absOffset < 0 || absOffset + ext.length > bytes.length) {
        validExtents = false;
        break;
      }
      if (idx === 0) firstOffset = absOffset;
      chunks.push(bytes.subarray(absOffset, absOffset + ext.length));
      totalLen += ext.length;
    }

    if (!validExtents || totalLen < 8) continue;

    let itemBytes: Uint8Array;
    if (chunks.length === 1) {
      itemBytes = chunks[0];
    } else {
      itemBytes = new Uint8Array(totalLen);
      let pos = 0;
      for (const c of chunks) {
        itemBytes.set(c, pos);
        pos += c.length;
      }
    }

    const tiff = extractIsobmffExifTiff(itemBytes);
    if (tiff) {
      result.hasExif = true;
      result.tiffBytes = tiff;
      result.segments.push({
        marker: 0,
        name: `${labelPrefix} EXIF`,
        offset: firstOffset,
        length: itemBytes.length,
        isMetadata: true,
        preservedOnScrub: false,
      });
      break;
    }
  }

  // Fallback width/height scan if ispe wasn't inside a standard top-level meta/iprp/ipco
  if (!result.width) {
    for (let i = 4; i + 16 < Math.min(bytes.length, 65536); i++) {
      if (
        bytes[i] === 0x69 &&
        bytes[i + 1] === 0x73 &&
        bytes[i + 2] === 0x70 &&
        bytes[i + 3] === 0x65
      ) {
        const w = u32(bytes, i + 8, false);
        const h = u32(bytes, i + 12, false);
        if (w > 0 && w < 30000 && h > 0 && h < 30000) {
          result.width = w;
          result.height = h;
          break;
        }
      }
    }
  }

  // Fallback EXIF scan for simplified containers without full iinf/iloc tables
  if (!result.tiffBytes) {
    const limit = Math.min(bytes.length - 12, 1024 * 512);
    for (let j = 0; j < limit; j++) {
      if (matchBytes(bytes, j, EXIF_HEADER_MAGIC)) {
        const t = j + 6;
        if (isTiffHeaderAt(bytes, t)) {
          result.hasExif = true;
          result.tiffBytes = bytes.subarray(
            t,
            Math.min(bytes.length, t + 65536),
          );
          result.segments.push({
            marker: 0,
            name: `${labelPrefix} EXIF`,
            offset: j,
            length: result.tiffBytes.length + 6,
            isMetadata: true,
            preservedOnScrub: false,
          });
          break;
        }
      }
    }
  }

  // Secondary fallback: direct TIFF header preceded by a 4-byte ISO 23008-12 offset (without Exif\0\0)
  if (!result.tiffBytes) {
    const limit = Math.min(bytes.length - 8, 1024 * 512);
    for (let j = 4; j < limit; j++) {
      if (!isTiffHeaderAt(bytes, j)) continue;
      const candidate = bytes.subarray(j, Math.min(bytes.length, j + 65536));
      const parsed = parseTiffBlock(candidate);
      if (parsed && parsed.rawTags.length > 0) {
        result.hasExif = true;
        result.tiffBytes = candidate;
        result.segments.push({
          marker: 0,
          name: `${labelPrefix} EXIF`,
          offset: j,
          length: candidate.length,
          isMetadata: true,
          preservedOnScrub: false,
        });
        break;
      }
    }
  }

  return result;
}

function strVal(v: TiffValue): string {
  return typeof v === "string" ? v : "";
}

export function parseImageMetadata(
  inputBytes: Uint8Array | ArrayBuffer,
  fileName?: string,
): ImageMetadata {
  const bytes =
    inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
  const format = detectFormat(bytes, fileName);
  let container = emptyContainer();

  if (format === "JPEG") container = parseJpegStructure(bytes);
  else if (format === "PNG") container = parsePngStructure(bytes);
  else if (format === "WebP") container = parseWebpStructure(bytes);
  else if (format === "HEIC" || format === "AVIF")
    container = parseHeicStructure(bytes, format);

  const tiffParsed = container.tiffBytes
    ? parseTiffBlock(container.tiffBytes)
    : null;
  const ifd0 = tiffParsed?.ifd0 ?? {};
  const exif = tiffParsed?.exif ?? {};
  const gps = tiffParsed?.gps ?? null;
  const rawTags: RawTag[] = tiffParsed ? [...tiffParsed.rawTags] : [];

  for (const comment of container.comments) {
    rawTags.push({
      group: "JPEG COM",
      tagHex: "0xFFFE",
      name: "Comment",
      value: comment,
    });
  }
  for (const tc of container.textChunks) {
    rawTags.push({
      group: "PNG Text",
      tagHex: "tEXt",
      name: tc.key,
      value: tc.value,
    });
  }

  const make = strVal(ifd0.Make);
  const model = strVal(ifd0.Model);
  let camera = "";
  if (make && model) {
    camera = model.toLowerCase().startsWith(make.toLowerCase())
      ? model
      : `${make} ${model}`;
  } else {
    camera = model || make;
  }

  let lens = strVal(exif.LensModel);
  if (!lens && typeof exif.LensMake === "string") lens = exif.LensMake;

  const exifW =
    typeof exif.PixelXDimension === "number" ? exif.PixelXDimension : null;
  const exifH =
    typeof exif.PixelYDimension === "number" ? exif.PixelYDimension : null;
  const width = container.width ?? exifW;
  const height = container.height ?? exifH;
  const dimensions = width && height ? `${width} x ${height} px` : "";

  const orientCode =
    typeof ifd0.Orientation === "number"
      ? ifd0.Orientation
      : (container.orientationOnlyValue ?? 0);
  const orientation = orientCode
    ? EXIF_ORIENTATION[orientCode] || String(orientCode)
    : "";

  const dateRaw =
    strVal(exif.DateTimeOriginal) ||
    strVal(exif.CreateDate) ||
    strVal(ifd0.ModifyDate);
  const dateOffset = strVal(exif.OffsetTimeOriginal) || strVal(exif.OffsetTime);
  const dateTaken = formatExifDate(dateRaw, dateOffset);

  let software = strVal(ifd0.Software);
  if (!software && container.textChunks.length > 0) {
    const swChunk = container.textChunks.find((tc) =>
      /^software$/i.test(tc.key),
    );
    if (swChunk) software = swChunk.value;
  }

  const isoVal = exif.ISO;
  const iso =
    typeof isoVal === "number"
      ? `ISO ${isoVal}`
      : Array.isArray(isoVal) && isoVal.length > 0
        ? `ISO ${isoVal[0]}`
        : "";

  const summary: ImageSummary = {
    camera,
    make,
    model,
    lens,
    focalLength: formatFocal(exif.FocalLength, exif.FocalLengthIn35mmFormat),
    aperture: formatAperture(exif.FNumber),
    shutterSpeed: formatExposure(exif.ExposureTime),
    iso,
    dateTaken,
    dateRaw,
    dimensions,
    width,
    height,
    orientation,
    software,
    artist: strVal(ifd0.Artist),
    copyright: strVal(ifd0.Copyright),
    exposureProgram:
      typeof exif.ExposureProgram === "number"
        ? EXPOSURE_PROGRAMS[exif.ExposureProgram] || ""
        : "",
    whiteBalance:
      typeof exif.WhiteBalance === "number"
        ? WHITE_BALANCE[exif.WhiteBalance] || ""
        : "",
  };

  const hasExif = Boolean(
    container.hasExif || (tiffParsed && tiffParsed.rawTags.length > 0),
  );
  const hasOrientationOnlyExif = Boolean(
    !hasExif && container.orientationOnlyValue !== null,
  );

  const metadataKinds: string[] = [];
  if (gps) metadataKinds.push("GPS");
  if (hasExif) metadataKinds.push("EXIF");
  if (container.hasXmp) metadataKinds.push("XMP");
  if (container.hasIptc) metadataKinds.push("IPTC");
  if (container.hasNonIccApp2) metadataKinds.push("APP2 (Non-ICC)");
  if (container.hasApp12) metadataKinds.push("APP12");
  if (container.hasNonColorApp14) metadataKinds.push("APP14 (Non-Color)");
  for (const label of container.otherAppLabels) {
    metadataKinds.push(label);
  }
  if (container.hasCom) metadataKinds.push("JPEG Comment");
  if (container.hasTrailingData) metadataKinds.push("Trailing Data");
  if (container.textChunks.length > 0 && !container.hasXmp)
    metadataKinds.push("PNG Text");

  const hasAnyMetadata = Boolean(
    rawTags.length > 0 ||
    hasExif ||
    container.hasXmp ||
    container.hasIptc ||
    container.hasApp12 ||
    container.hasNonColorApp14 ||
    container.hasNonIccApp2 ||
    container.hasOtherAppMetadata ||
    container.hasCom ||
    container.hasTrailingData ||
    gps,
  );

  const privacyRisk: PrivacyRiskLevel = gps
    ? "high"
    : hasAnyMetadata
      ? "medium"
      : "none";

  return {
    fileName: fileName || "photo.jpg",
    format,
    byteLength: bytes.length,
    byteSizeFormatted: formatBytes(bytes.length),
    tiffEndian: tiffParsed ? tiffParsed.endian : "",
    summary,
    gps,
    privacyRisk,
    hasGps: Boolean(gps),
    hasExif,
    hasOrientationOnlyExif,
    hasXmp: Boolean(container.hasXmp),
    hasIptc: Boolean(container.hasIptc),
    hasApp12: Boolean(container.hasApp12),
    hasNonColorApp14: Boolean(container.hasNonColorApp14),
    hasNonIccApp2: Boolean(container.hasNonIccApp2),
    hasOtherAppMetadata: Boolean(container.hasOtherAppMetadata),
    hasCom: Boolean(container.hasCom),
    hasTrailingData: Boolean(container.hasTrailingData),
    trailingByteCount: container.trailingByteCount,
    isTruncated: Boolean(container.isTruncated),
    hasValidStructure: Boolean(container.hasValidStructure),
    hasIccProfile: Boolean(container.hasIccProfile),
    hasAnyMetadata,
    metadataKinds,
    exifTagCount: rawTags.length,
    rawTags,
    segments: container.segments,
    canLosslessScrub: format === "JPEG",
  };
}

/**
 * Losslessly scrubs a JPEG using an explicit marker ALLOWLIST:
 * - Preserves ONLY: SOI, SOF*, DHT, DQT, DRI, DAC, RST*, SOS..EOI scans,
 *   APP0 (JFIF), APP2 (ICC_PROFILE when preserveIccProfile !== false),
 *   APP14 (12-byte Adobe color transform), and an optional minimal 1-tag
 *   Orientation-only APP1 when the original photo has EXIF Orientation 2..8.
 * - Strips EVERY other APPn marker (0xE1..0xEF including GoPro APP6 & C2PA APP11),
 *   COM (0xFE) even between progressive scans, and all trailing data after EOI
 *   (such as Motion Photo video payloads).
 * - Throws an Error if the JPEG is truncated or missing valid SOS / EOI markers.
 */
export function scrubJpegLossless(
  inputBytes: Uint8Array | ArrayBuffer,
  options?: ScrubOptions,
): ScrubResult {
  const bytes =
    inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Invalid or truncated JPEG image: missing SOI marker.");
  }

  const preserveIccProfile = options?.preserveIccProfile !== false;
  const preserveOrientation = options?.preserveOrientation !== false;
  const keptChunks: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  const removedSegments: ScrubSegmentRecord[] = [];
  const preservedSegments: ScrubSegmentRecord[] = [];
  let preservedIcc = false;
  let detectedOrientation: number | null = null;
  let alreadyKeptOrientationApp1 = false;
  let hasSos = false;
  let hasEoi = false;
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      throw new Error(
        "Invalid or truncated JPEG image: unexpected data before EOI.",
      );
    }
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) {
      throw new Error("Invalid or truncated JPEG image: truncated marker.");
    }
    const marker = bytes[offset++];

    if (marker === 0xd9) {
      hasEoi = true;
      keptChunks.push(bytes.subarray(markerStart, offset));
      if (offset < bytes.length) {
        removedSegments.push({
          marker: 0,
          label: "Trailing Data After EOI",
          bytes: bytes.length - offset,
        });
      }
      break;
    }

    if (marker === 0xda) {
      if (offset + 2 > bytes.length) {
        throw new Error(
          "Invalid or truncated JPEG image: truncated SOS header.",
        );
      }
      const sosHeaderLen = (bytes[offset] << 8) | bytes[offset + 1];
      if (sosHeaderLen < 2 || offset + sosHeaderLen > bytes.length) {
        throw new Error(
          "Invalid or truncated JPEG image: SOS header length exceeds file bounds.",
        );
      }
      const ecsStart = offset + sosHeaderLen;
      const scan = advancePastEntropyScan(bytes, ecsStart);
      if (scan.truncated) {
        throw new Error(
          "Invalid or truncated JPEG image: truncated scan data before EOI.",
        );
      }
      hasSos = true;
      keptChunks.push(bytes.subarray(markerStart, scan.nextOffset));
      offset = scan.nextOffset;
      continue;
    }

    // Standalone restart markers (RST0..RST7) are allowlisted
    if (marker >= 0xd0 && marker <= 0xd7) {
      keptChunks.push(bytes.subarray(markerStart, offset));
      continue;
    }

    // Standalone TEM marker (0x01) is stripped
    if (marker === 0x01) {
      removedSegments.push({
        marker,
        label: "TEM (Non-Allowlisted)",
        bytes: offset - markerStart,
      });
      continue;
    }

    if (offset + 2 > bytes.length) {
      throw new Error(
        "Invalid or truncated JPEG image: truncated segment length.",
      );
    }

    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) {
      throw new Error(
        "Invalid or truncated JPEG image: segment length exceeds file bounds.",
      );
    }

    const dataStart = offset + 2;
    const dataLen = segLen - 2;
    const segEnd = offset + segLen;
    const segTotalLen = segEnd - markerStart;

    let shouldKeep = false;
    let stripLabel = "";
    let preserveLabel = "";

    if (
      isSofMarker(marker) ||
      marker === 0xc4 || // DHT
      marker === 0xcc || // DAC
      marker === 0xdb || // DQT
      marker === 0xdd // DRI
    ) {
      shouldKeep = true;
    } else if (marker === 0xe0) {
      if (isJfifApp0Payload(bytes, dataStart, dataLen)) {
        shouldKeep = true;
      } else {
        stripLabel = "APP0 (Non-JFIF Metadata)";
      }
    } else if (marker === 0xe1) {
      if (dataLen >= 6 && matchBytes(bytes, dataStart, EXIF_HEADER_MAGIC)) {
        const tiffSlice = bytes.subarray(dataStart + 6, dataStart + dataLen);
        const orientOnly = parseOrientationOnlyExifTiff(tiffSlice);
        if (orientOnly !== null) {
          if (detectedOrientation === null) {
            detectedOrientation = orientOnly;
          }
          if (preserveOrientation && !alreadyKeptOrientationApp1) {
            shouldKeep = true;
            alreadyKeptOrientationApp1 = true;
            preserveLabel = "APP1 (Orientation Only)";
          } else {
            stripLabel = "APP1 (Orientation Only)";
          }
        } else {
          if (detectedOrientation === null) {
            const parsedTiff = parseTiffBlock(tiffSlice);
            const o = parsedTiff?.ifd0.Orientation;
            if (typeof o === "number" && o >= 2 && o <= 8) {
              detectedOrientation = o;
            }
          }
          stripLabel = "APP1 (EXIF)";
        }
      } else if (
        (dataLen >= XMP_APP1_MAGIC.length &&
          matchBytes(bytes, dataStart, XMP_APP1_MAGIC)) ||
        (dataLen >= XMP_EXT_APP1_MAGIC.length &&
          matchBytes(bytes, dataStart, XMP_EXT_APP1_MAGIC))
      ) {
        stripLabel = "APP1 (XMP)";
      } else {
        stripLabel = "APP1 (Metadata)";
      }
    } else if (marker === 0xe2) {
      if (isIccApp2Payload(bytes, dataStart, dataLen)) {
        if (preserveIccProfile) {
          shouldKeep = true;
          preservedIcc = true;
          preserveLabel = "APP2 (ICC Color Profile)";
        } else {
          stripLabel = "APP2 (ICC Color Profile)";
        }
      } else {
        stripLabel = "APP2 (Non-ICC Metadata)";
      }
    } else if (marker === 0xec) {
      stripLabel = "APP12 (Picture Info)";
    } else if (marker === 0xed) {
      stripLabel = "APP13 (IPTC)";
    } else if (marker === 0xee) {
      if (isAdobeColorApp14Payload(bytes, dataStart, dataLen)) {
        shouldKeep = true;
        preserveLabel = "APP14 (Adobe Color)";
      } else {
        stripLabel = "APP14 (Non-Color Metadata)";
      }
    } else if (marker === 0xfe) {
      stripLabel = "COM (Comment)";
    } else {
      // Explicit allowlist: strip every other APPn (e.g., GoPro APP6, C2PA APP11) & unknown segment
      stripLabel = describeNonAllowlistedMarker(marker).segName;
    }

    if (shouldKeep) {
      keptChunks.push(bytes.subarray(markerStart, segEnd));
      if (preserveLabel) {
        preservedSegments.push({
          marker,
          label: preserveLabel,
          bytes: segTotalLen,
        });
      }
    } else {
      removedSegments.push({ marker, label: stripLabel, bytes: segTotalLen });
    }

    offset = segEnd;
  }

  if (!hasSos) {
    throw new Error(
      "Invalid or truncated JPEG image: missing SOS (Start of Scan) marker.",
    );
  }
  if (!hasEoi) {
    throw new Error(
      "Invalid or truncated JPEG image: missing EOI (End of Image) marker.",
    );
  }

  let preservedOrientation: number | null = null;
  if (
    preserveOrientation &&
    detectedOrientation !== null &&
    detectedOrientation >= 2 &&
    detectedOrientation <= 8
  ) {
    preservedOrientation = detectedOrientation;
    if (!alreadyKeptOrientationApp1) {
      const orientApp1 = buildMinimalOrientationApp1(detectedOrientation);
      // Insert right after APP0 (JFIF) if present as first segment, otherwise right after SOI
      const insertIndex =
        keptChunks.length > 1 &&
        keptChunks[1].length >= 2 &&
        keptChunks[1][0] === 0xff &&
        keptChunks[1][1] === 0xe0
          ? 2
          : 1;
      keptChunks.splice(insertIndex, 0, orientApp1);
      preservedSegments.push({
        marker: 0xe1,
        label: "APP1 (Orientation Only)",
        bytes: orientApp1.length,
      });
    }
  }

  let totalLen = 0;
  for (const chunk of keptChunks) totalLen += chunk.length;
  const cleanBytes = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of keptChunks) {
    cleanBytes.set(chunk, pos);
    pos += chunk.length;
  }

  const verification = parseImageMetadata(cleanBytes, "clean.jpg");
  const verifiedClean =
    verification.hasValidStructure &&
    !verification.isTruncated &&
    verification.exifTagCount === 0 &&
    !verification.hasExif &&
    !verification.hasGps &&
    !verification.hasXmp &&
    !verification.hasIptc &&
    !verification.hasApp12 &&
    !verification.hasNonColorApp14 &&
    !verification.hasNonIccApp2 &&
    !verification.hasOtherAppMetadata &&
    !verification.hasCom &&
    !verification.hasTrailingData &&
    !verification.hasAnyMetadata;

  return {
    cleanBytes,
    originalBytes: bytes.length,
    cleanByteLength: cleanBytes.length,
    bytesRemoved: Math.max(0, bytes.length - cleanBytes.length),
    removedSegments,
    preservedSegments,
    preservedIccProfile: preservedIcc,
    preservedOrientation,
    verifiedClean,
    verification,
  };
}
