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
  hasXmp: boolean;
  hasIptc: boolean;
  hasApp12: boolean;
  hasNonColorApp14: boolean;
  hasNonIccApp2: boolean;
  hasCom: boolean;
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
  hasExif: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasApp12: boolean;
  hasNonColorApp14: boolean;
  hasNonIccApp2: boolean;
  hasCom: boolean;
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
  // Standard Adobe APP14 color transform marker is 12 bytes starting with "Adobe"
  return dataLen >= 12 && matchBytes(bytes, dataStart, ADOBE_APP14_MAGIC);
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
    hasExif: false,
    hasXmp: false,
    hasIptc: false,
    hasApp12: false,
    hasNonColorApp14: false,
    hasNonIccApp2: false,
    hasCom: false,
    hasIccProfile: false,
    comments: [],
    textChunks: [],
    segments: [],
  };
}

function parseJpegStructure(bytes: Uint8Array): ContainerParseResult {
  const result = emptyContainer();
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return result;
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];

    if (marker === 0xd9) {
      result.segments.push({
        marker: 0xd9,
        name: "EOI",
        offset: markerStart,
        length: offset - markerStart,
        isMetadata: false,
        preservedOnScrub: true,
      });
      break;
    }
    if (marker === 0xda) {
      result.segments.push({
        marker: 0xda,
        name: "SOS (Image Stream)",
        offset: markerStart,
        length: bytes.length - markerStart,
        isMetadata: false,
        preservedOnScrub: true,
      });
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) break;

    const dataStart = offset + 2;
    const dataLen = segLen - 2;
    let segName = `0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}`;
    let isMetadata = false;
    let preservedOnScrub = true;

    if (marker === 0xe0) {
      segName = "APP0 (JFIF)";
    } else if (marker === 0xe1) {
      isMetadata = true;
      preservedOnScrub = false;
      if (dataLen >= 6 && matchBytes(bytes, dataStart, EXIF_HEADER_MAGIC)) {
        segName = "APP1 (EXIF)";
        result.hasExif = true;
        if (!result.tiffBytes) {
          result.tiffBytes = bytes.subarray(dataStart + 6, dataStart + dataLen);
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
        isMetadata = true;
        preservedOnScrub = false;
      }
    } else if (marker === 0xec) {
      segName = "APP12 (Picture Info)";
      result.hasApp12 = true;
      isMetadata = true;
      preservedOnScrub = false;
    } else if (marker === 0xed) {
      segName = "APP13 (IPTC)";
      result.hasIptc = true;
      isMetadata = true;
      preservedOnScrub = false;
    } else if (marker === 0xee) {
      if (isAdobeColorApp14Payload(bytes, dataStart, dataLen)) {
        segName = "APP14 (Adobe Color)";
        isMetadata = false;
        preservedOnScrub = true;
      } else {
        segName = "APP14 (Non-Color Metadata)";
        result.hasNonColorApp14 = true;
        isMetadata = true;
        preservedOnScrub = false;
      }
    } else if (marker === 0xfe) {
      segName = "COM (Comment)";
      result.hasCom = true;
      isMetadata = true;
      preservedOnScrub = false;
      const comTxt = readUtf8(bytes, dataStart, dataLen);
      if (comTxt) result.comments.push(comTxt);
    } else if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      segName = `SOF${marker - 0xc0}`;
      if (dataLen >= 5 && !result.width) {
        result.height = (bytes[dataStart + 1] << 8) | bytes[dataStart + 2];
        result.width = (bytes[dataStart + 3] << 8) | bytes[dataStart + 4];
      }
    } else if (marker === 0xdb) {
      segName = "DQT (Quantization)";
    } else if (marker === 0xc4) {
      segName = "DHT (Huffman)";
    }

    result.segments.push({
      marker,
      name: segName,
      offset: markerStart,
      length: offset + segLen - markerStart,
      isMetadata,
      preservedOnScrub,
    });
    offset += segLen;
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

function parseHeicStructure(bytes: Uint8Array): ContainerParseResult {
  const result = emptyContainer();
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
  const limit = Math.min(bytes.length - 14, 1024 * 512);
  for (let j = 0; j < limit; j++) {
    if (matchBytes(bytes, j, EXIF_HEADER_MAGIC)) {
      const t = j + 6;
      if (
        (bytes[t] === 0x49 &&
          bytes[t + 1] === 0x49 &&
          bytes[t + 2] === 0x2a &&
          bytes[t + 3] === 0x00) ||
        (bytes[t] === 0x4d &&
          bytes[t + 1] === 0x4d &&
          bytes[t + 2] === 0x00 &&
          bytes[t + 3] === 0x2a)
      ) {
        result.hasExif = true;
        result.tiffBytes = bytes.subarray(t, Math.min(bytes.length, t + 65536));
        result.segments.push({
          marker: 0,
          name: "HEIC EXIF",
          offset: j,
          length: result.tiffBytes.length + 6,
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
    container = parseHeicStructure(bytes);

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
    typeof ifd0.Orientation === "number" ? ifd0.Orientation : 0;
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
  const metadataKinds: string[] = [];
  if (gps) metadataKinds.push("GPS");
  if (hasExif) metadataKinds.push("EXIF");
  if (container.hasXmp) metadataKinds.push("XMP");
  if (container.hasIptc) metadataKinds.push("IPTC");
  if (container.hasNonIccApp2) metadataKinds.push("APP2 (Non-ICC)");
  if (container.hasApp12) metadataKinds.push("APP12");
  if (container.hasNonColorApp14) metadataKinds.push("APP14 (Non-Color)");
  if (container.hasCom) metadataKinds.push("JPEG Comment");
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
    container.hasCom ||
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
    hasXmp: Boolean(container.hasXmp),
    hasIptc: Boolean(container.hasIptc),
    hasApp12: Boolean(container.hasApp12),
    hasNonColorApp14: Boolean(container.hasNonColorApp14),
    hasNonIccApp2: Boolean(container.hasNonIccApp2),
    hasCom: Boolean(container.hasCom),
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
 * Losslessly strips EXIF/XMP (APP1), non-ICC APP2 (optional ICC strip), APP12,
 * IPTC (APP13), non-color APP14, and COM (0xFE) segments from JPEG bytes while
 * preserving APP0 (JFIF), APP2 ICC_PROFILE (sRGB/Display P3 by default), Adobe
 * APP14 color transform, SOF, DQT, DHT, and the entire SOS entropy-coded pixel
 * payload byte-for-byte with zero re-encoding.
 */
export function scrubJpegLossless(
  inputBytes: Uint8Array | ArrayBuffer,
  options?: ScrubOptions,
): ScrubResult {
  const bytes =
    inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Not a valid JPEG file.");
  }

  const preserveIccProfile = options?.preserveIccProfile !== false;
  const keptChunks: Uint8Array[] = [bytes.subarray(0, 2)]; // SOI
  const removedSegments: ScrubSegmentRecord[] = [];
  const preservedSegments: ScrubSegmentRecord[] = [];
  let preservedIcc = false;
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      keptChunks.push(bytes.subarray(offset));
      break;
    }
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];

    if (marker === 0xda) {
      // SOS: copy header + entire entropy-coded image stream + EOI byte-for-byte intact
      keptChunks.push(bytes.subarray(markerStart));
      break;
    }
    if (marker === 0xd9) {
      keptChunks.push(bytes.subarray(markerStart, offset));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      keptChunks.push(bytes.subarray(markerStart, offset));
      continue;
    }
    if (offset + 2 > bytes.length) {
      keptChunks.push(bytes.subarray(markerStart));
      break;
    }

    const segLen = (bytes[offset] << 8) | bytes[offset + 1];
    if (segLen < 2 || offset + segLen > bytes.length) {
      keptChunks.push(bytes.subarray(markerStart));
      break;
    }
    const dataStart = offset + 2;
    const dataLen = segLen - 2;
    const segEnd = offset + segLen;
    const segTotalLen = segEnd - markerStart;

    let shouldStrip = false;
    let stripLabel = "";
    let preserveLabel = "";

    if (marker === 0xe1) {
      shouldStrip = true;
      stripLabel = "APP1 (Metadata)";
      if (dataLen >= 6 && matchBytes(bytes, dataStart, EXIF_HEADER_MAGIC)) {
        stripLabel = "APP1 (EXIF)";
      } else if (
        (dataLen >= XMP_APP1_MAGIC.length &&
          matchBytes(bytes, dataStart, XMP_APP1_MAGIC)) ||
        (dataLen >= XMP_EXT_APP1_MAGIC.length &&
          matchBytes(bytes, dataStart, XMP_EXT_APP1_MAGIC))
      ) {
        stripLabel = "APP1 (XMP)";
      }
    } else if (marker === 0xe2) {
      if (isIccApp2Payload(bytes, dataStart, dataLen)) {
        if (preserveIccProfile) {
          shouldStrip = false;
          preservedIcc = true;
          preserveLabel = "APP2 (ICC Color Profile)";
        } else {
          shouldStrip = true;
          stripLabel = "APP2 (ICC Color Profile)";
        }
      } else {
        shouldStrip = true;
        stripLabel = "APP2 (Non-ICC Metadata)";
      }
    } else if (marker === 0xec) {
      shouldStrip = true;
      stripLabel = "APP12 (Picture Info)";
    } else if (marker === 0xed) {
      shouldStrip = true;
      stripLabel = "APP13 (IPTC)";
    } else if (marker === 0xee) {
      if (isAdobeColorApp14Payload(bytes, dataStart, dataLen)) {
        shouldStrip = false;
        preserveLabel = "APP14 (Adobe Color)";
      } else {
        shouldStrip = true;
        stripLabel = "APP14 (Non-Color Metadata)";
      }
    } else if (marker === 0xfe) {
      shouldStrip = true;
      stripLabel = "COM (Comment)";
    }

    if (shouldStrip) {
      removedSegments.push({ marker, label: stripLabel, bytes: segTotalLen });
    } else {
      keptChunks.push(bytes.subarray(markerStart, segEnd));
      if (preserveLabel) {
        preservedSegments.push({
          marker,
          label: preserveLabel,
          bytes: segTotalLen,
        });
      }
    }

    offset = segEnd;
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
    verification.exifTagCount === 0 &&
    !verification.hasExif &&
    !verification.hasGps &&
    !verification.hasXmp &&
    !verification.hasIptc &&
    !verification.hasApp12 &&
    !verification.hasNonColorApp14 &&
    !verification.hasNonIccApp2 &&
    !verification.hasCom;

  return {
    cleanBytes,
    originalBytes: bytes.length,
    cleanByteLength: cleanBytes.length,
    bytesRemoved: bytes.length - cleanBytes.length,
    removedSegments,
    preservedSegments,
    preservedIccProfile: preservedIcc,
    verifiedClean,
    verification,
  };
}
