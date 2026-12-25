import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

// Compile src/lib/exif.ts and src/lib/files.ts into an ephemeral temp dir so tests run directly against TS sources
const tmpBuildDir = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-offline-exif-test-"));

function compileLibModule(relPath) {
  const absSrc = path.join(REPO_ROOT, relPath);
  const source = fs.readFileSync(absSrc, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      strict: true,
    },
    fileName: absSrc,
  });
  const outName = path.basename(relPath).replace(/\.ts$/, ".js");
  const outPath = path.join(tmpBuildDir, outName);
  fs.writeFileSync(outPath, transpiled.outputText, "utf8");
  return outPath;
}

compileLibModule("src/lib/exif.ts");
compileLibModule("src/lib/files.ts");

const exif = require(path.join(tmpBuildDir, "exif.js"));
const files = require(path.join(tmpBuildDir, "files.js"));

after(() => {
  fs.rmSync(tmpBuildDir, { recursive: true, force: true });
});

// --- Programmatic Binary Fixture Builders (II and MM TIFF, JPEG, PNG, WebP) ---

function pushU16(arr, v, le) {
  if (le) arr.push(v & 0xff, (v >> 8) & 0xff);
  else arr.push((v >> 8) & 0xff, v & 0xff);
}

function pushU32(arr, v, le) {
  if (le) arr.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);
  else arr.push((v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff);
}

function encodeAsciiZ(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0x7f);
  out.push(0);
  return out;
}

function buildIfdSection(entries, startOffset, le) {
  const sorted = entries.slice().sort((a, b) => a.tag - b.tag);
  const headerSize = 2 + sorted.length * 12 + 4;
  let dataCursor = startOffset + headerSize;
  const buf = [];
  const extra = [];
  pushU16(buf, sorted.length, le);

  for (const e of sorted) {
    pushU16(buf, e.tag, le);
    pushU16(buf, e.type, le);
    pushU32(buf, e.count, le);
    if (e.valueBytes.length <= 4) {
      for (let k = 0; k < 4; k++) buf.push(k < e.valueBytes.length ? e.valueBytes[k] : 0);
    } else {
      pushU32(buf, dataCursor, le);
      for (const b of e.valueBytes) extra.push(b);
      dataCursor += e.valueBytes.length;
      if (dataCursor % 2 === 1) {
        extra.push(0);
        dataCursor++;
      }
    }
  }
  pushU32(buf, 0, le); // next IFD = 0
  return buf.concat(extra);
}

function asciiEntry(tag, str) {
  const b = encodeAsciiZ(str);
  return { tag, type: 2, count: b.length, valueBytes: b };
}

function byteEntry(tag, val) {
  return { tag, type: 1, count: 1, valueBytes: [val & 0xff] };
}

function shortEntry(tag, val, le) {
  const b = [];
  pushU16(b, val, le);
  return { tag, type: 3, count: 1, valueBytes: b };
}

function longEntry(tag, val, le) {
  const b = [];
  pushU32(b, val, le);
  return { tag, type: 4, count: 1, valueBytes: b };
}

function ratEntry(tag, num, den, le) {
  const b = [];
  pushU32(b, num, le);
  pushU32(b, den, le);
  return { tag, type: 5, count: 1, valueBytes: b };
}

function rat3Entry(tag, aNum, aDen, bNum, bDen, cNum, cDen, le) {
  const b = [];
  pushU32(b, aNum, le);
  pushU32(b, aDen, le);
  pushU32(b, bNum, le);
  pushU32(b, bDen, le);
  pushU32(b, cNum, le);
  pushU32(b, cDen, le);
  return { tag, type: 5, count: 3, valueBytes: b };
}

function buildSyntheticTiff({
  le,
  make,
  model,
  lensModel,
  dateTime,
  offsetTime,
  latRef,
  latDms,
  lonRef,
  lonDms,
  altMeters,
  altRef = 0,
}) {
  const ifd0DraftEntries = [
    asciiEntry(0x010f, make),
    asciiEntry(0x0110, model),
    shortEntry(0x0112, 1, le),
    asciiEntry(0x0131, "OfflineTest 1.0"),
    asciiEntry(0x0132, dateTime),
    longEntry(0x8769, 0, le),
    longEntry(0x8825, 0, le),
  ];

  const tiffHeaderSize = 8;
  const ifd0Draft = buildIfdSection(ifd0DraftEntries, tiffHeaderSize, le);
  const exifOffset = tiffHeaderSize + ifd0Draft.length;

  const exifEntries = [
    ratEntry(0x829a, 1, 640, le), // 1/640 s
    ratEntry(0x829d, 18, 10, le), // f/1.8
    shortEntry(0x8822, 2, le),
    shortEntry(0x8827, 80, le), // ISO 80
    asciiEntry(0x9003, dateTime),
    asciiEntry(0x9004, dateTime),
    asciiEntry(0x9010, offsetTime),
    asciiEntry(0x9011, offsetTime),
    ratEntry(0x920a, 6765, 1000, le), // 6.765 mm
    shortEntry(0xa405, 24, le), // 24mm eq
    asciiEntry(0xa434, lensModel),
  ];
  const exifBytes = buildIfdSection(exifEntries, exifOffset, le);
  const gpsOffset = exifOffset + exifBytes.length;

  const gpsEntries = [
    asciiEntry(0x0001, latRef),
    rat3Entry(0x0002, latDms[0][0], latDms[0][1], latDms[1][0], latDms[1][1], latDms[2][0], latDms[2][1], le),
    asciiEntry(0x0003, lonRef),
    rat3Entry(0x0004, lonDms[0][0], lonDms[0][1], lonDms[1][0], lonDms[1][1], lonDms[2][0], lonDms[2][1], le),
    byteEntry(0x0005, altRef),
    ratEntry(0x0006, Math.round(altMeters * 10), 10, le),
    asciiEntry(0x001d, "2025:09:18"),
  ];
  const gpsBytes = buildIfdSection(gpsEntries, gpsOffset, le);

  const ifd0FinalEntries = [
    asciiEntry(0x010f, make),
    asciiEntry(0x0110, model),
    shortEntry(0x0112, 1, le),
    asciiEntry(0x0131, "OfflineTest 1.0"),
    asciiEntry(0x0132, dateTime),
    longEntry(0x8769, exifOffset, le),
    longEntry(0x8825, gpsOffset, le),
  ];
  const ifd0Bytes = buildIfdSection(ifd0FinalEntries, tiffHeaderSize, le);

  const header = le ? [0x49, 0x49] : [0x4d, 0x4d];
  pushU16(header, 42, le);
  pushU32(header, 8, le);

  return new Uint8Array([...header, ...ifd0Bytes, ...exifBytes, ...gpsBytes]);
}

function makeJpegSegment(marker, payloadBytes) {
  const segLen = payloadBytes.length + 2;
  const out = new Uint8Array(2 + segLen);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = (segLen >> 8) & 0xff;
  out[3] = segLen & 0xff;
  out.set(payloadBytes, 4);
  return out;
}

function buildSyntheticJpeg({ tiffBytes, width = 4032, height = 3024, includeExtras = true }) {
  const parts = [];
  // SOI
  parts.push(new Uint8Array([0xff, 0xd8]));

  // APP0 JFIF
  const jfif = Buffer.from([0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  parts.push(makeJpegSegment(0xe0, jfif));

  // APP1 EXIF
  const exifPayload = new Uint8Array(6 + tiffBytes.length);
  exifPayload.set(Buffer.from("Exif\0\0", "ascii"), 0);
  exifPayload.set(tiffBytes, 6);
  parts.push(makeJpegSegment(0xe1, exifPayload));

  // APP2 Display P3 ICC Profile (MUST be preserved!)
  const iccPayload = Buffer.concat([
    Buffer.from("ICC_PROFILE\0", "ascii"),
    Buffer.from([0x01, 0x01]),
    Buffer.from("Display P3 synthetic ICC profile payload 0123456789", "ascii"),
  ]);
  parts.push(makeJpegSegment(0xe2, iccPayload));

  if (includeExtras) {
    // APP1 XMP
    const xmpPrefix = Buffer.from(
      [
        0x68, 0x74, 0x74, 0x70, 0x3a, 0x2f, 0x2f, 0x6e, 0x73, 0x2e, 0x61, 0x64, 0x6f, 0x62, 0x65, 0x2e, 0x63, 0x6f,
        0x6d, 0x2f, 0x78, 0x61, 0x70, 0x2f, 0x31, 0x2e, 0x30, 0x2f, 0x00,
      ],
    );
    const xmpBody = Buffer.from("<x:xmpmeta>Synthetic XMP</x:xmpmeta>", "utf8");
    parts.push(makeJpegSegment(0xe1, Buffer.concat([xmpPrefix, xmpBody])));

    // Non-ICC APP2 (MPF metadata - should be stripped)
    parts.push(makeJpegSegment(0xe2, Buffer.from("MPF\0synthetic-non-icc-app2", "ascii")));

    // APP12 Picture Info (should be stripped)
    parts.push(makeJpegSegment(0xec, Buffer.from("Ducky\0synthetic-app12", "ascii")));

    // APP13 IPTC (should be stripped)
    parts.push(makeJpegSegment(0xed, Buffer.from("Photoshop 3.0\x008BIMsynthetic-iptc", "ascii")));

    // APP14 Adobe Color Transform (12 bytes starting with "Adobe" - should be preserved!)
    const adobeColor = Buffer.concat([Buffer.from("Adobe", "ascii"), Buffer.from([0x00, 0x64, 0x00, 0x00, 0x00, 0x00, 0x01])]);
    parts.push(makeJpegSegment(0xee, adobeColor));

    // APP14 Non-Color (should be stripped!)
    parts.push(makeJpegSegment(0xee, Buffer.from("CustomVendorTag12345", "ascii")));

    // COM Comment (should be stripped!)
    parts.push(makeJpegSegment(0xfe, Buffer.from("Private camera comment with location note", "utf8")));
  }

  // DQT (minimal quantization table)
  const dqt = new Uint8Array(65);
  dqt[0] = 0;
  dqt.fill(16, 1);
  parts.push(makeJpegSegment(0xdb, dqt));

  // SOF0 (Baseline DCT) with dimensions
  const sof0 = new Uint8Array([
    0x08, // 8-bit precision
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x01, // 1 component
    0x01,
    0x11,
    0x00,
  ]);
  parts.push(makeJpegSegment(0xc0, sof0));

  // DHT (minimal Huffman table)
  parts.push(makeJpegSegment(0xc4, new Uint8Array([0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])));

  // SOS + synthetic entropy-coded image stream + EOI (must survive byte-for-byte!)
  const sosAndPayload = Buffer.from([
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    // Synthetic entropy-coded scan bytes including stuffed 0xFF 0x00 sequence
    0xab, 0xcd, 0xef, 0x12, 0x34, 0xff, 0x00, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0, 0x42, 0x19, 0x87,
    // EOI
    0xff, 0xd9,
  ]);
  parts.push(sosAndPayload);

  return {
    jpegBytes: Buffer.concat(parts),
    iccPayload,
    sosAndPayload,
  };
}

function findSosSlice(jpegBytes) {
  let offset = 2;
  while (offset < jpegBytes.length) {
    if (jpegBytes[offset] !== 0xff) break;
    const markerStart = offset;
    while (offset < jpegBytes.length && jpegBytes[offset] === 0xff) offset++;
    const marker = jpegBytes[offset++];
    if (marker === 0xda) {
      return jpegBytes.subarray(markerStart);
    }
    if (marker === 0xd9) break;
    const segLen = (jpegBytes[offset] << 8) | jpegBytes[offset + 1];
    offset += segLen;
  }
  return null;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4); // parser reads chunk layout; CRC placeholder is 4 bytes
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildSyntheticPng(tiffBytes) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1920, 0);
  ihdr.writeUInt32BE(1080, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const text = Buffer.from("Software\0OfflineMacTools Test", "utf8");
  const itxt = Buffer.from("XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta>PNG XMP</x:xmpmeta>", "utf8");
  const iccp = Buffer.from("Display P3\0\0synthetic", "utf8");
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("iCCP", iccp),
    pngChunk("eXIf", Buffer.from(tiffBytes)),
    pngChunk("tEXt", text),
    pngChunk("iTXt", itxt),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function riffChunk(fourcc, data) {
  const hdr = Buffer.alloc(8);
  hdr.write(fourcc, 0, 4, "ascii");
  hdr.writeUInt32LE(data.length, 4);
  const pad = data.length % 2 === 1 ? Buffer.from([0]) : Buffer.alloc(0);
  return Buffer.concat([hdr, data, pad]);
}

function buildSyntheticWebp(tiffBytes) {
  // VP8X chunk: flags(4) + width-1 (3 bytes LE) + height-1 (3 bytes LE)
  const vp8x = Buffer.alloc(10);
  const wMinus1 = 2560 - 1;
  const hMinus1 = 1440 - 1;
  vp8x[4] = wMinus1 & 0xff;
  vp8x[5] = (wMinus1 >> 8) & 0xff;
  vp8x[6] = (wMinus1 >> 16) & 0xff;
  vp8x[7] = hMinus1 & 0xff;
  vp8x[8] = (hMinus1 >> 8) & 0xff;
  vp8x[9] = (hMinus1 >> 16) & 0xff;

  const exifData = Buffer.concat([Buffer.from("Exif\0\0", "ascii"), Buffer.from(tiffBytes)]);
  const xmpData = Buffer.from("<x:xmpmeta>WebP XMP</x:xmpmeta>", "utf8");
  const iccpData = Buffer.from("Synthetic WebP ICC", "ascii");

  const body = Buffer.concat([
    Buffer.from("WEBP", "ascii"),
    riffChunk("VP8X", vp8x),
    riffChunk("ICCP", iccpData),
    riffChunk("EXIF", exifData),
    riffChunk("XMP ", xmpData),
  ]);
  const riffHeader = Buffer.alloc(8);
  riffHeader.write("RIFF", 0, 4, "ascii");
  riffHeader.writeUInt32LE(body.length, 4);
  return Buffer.concat([riffHeader, body]);
}

// --- Test Suites ---

describe("EXIF/GPS binary parser & lossless JPEG scrubber", () => {
  it("parses Little-Endian (II) JPEG EXIF/GPS and losslessly scrubs while preserving SOS & ICC Profile", () => {
    // Yosemite Valley: 37 deg 44' 44.1" N, 119 deg 35' 37.0" W, Alt 1218.0 m
    const tiffII = buildSyntheticTiff({
      le: true,
      make: "Apple",
      model: "iPhone 16 Pro",
      lensModel: "iPhone 16 Pro back triple camera 6.765mm f/1.78",
      dateTime: "2025:09:18 17:42:15",
      offsetTime: "-07:00",
      latRef: "N",
      latDms: [
        [37, 1],
        [44, 1],
        [441, 10],
      ],
      lonRef: "W",
      lonDms: [
        [119, 1],
        [35, 1],
        [370, 10],
      ],
      altMeters: 1218,
      altRef: 0,
    });

    const { jpegBytes, iccPayload, sosAndPayload } = buildSyntheticJpeg({
      tiffBytes: tiffII,
      width: 4032,
      height: 3024,
      includeExtras: true,
    });

    const meta = exif.parseImageMetadata(jpegBytes, "yosemite-ii.jpg");
    assert.equal(meta.format, "JPEG");
    assert.equal(meta.tiffEndian, "Little-endian (II)");
    assert.equal(meta.privacyRisk, "high");
    assert.equal(meta.hasGps, true);
    assert.equal(meta.hasExif, true);
    assert.equal(meta.hasXmp, true);
    assert.equal(meta.hasIptc, true);
    assert.equal(meta.hasApp12, true);
    assert.equal(meta.hasNonColorApp14, true);
    assert.equal(meta.hasNonIccApp2, true);
    assert.equal(meta.hasCom, true);
    assert.equal(meta.hasIccProfile, true);
    assert.equal(meta.canLosslessScrub, true);

    assert.equal(meta.summary.make, "Apple");
    assert.equal(meta.summary.model, "iPhone 16 Pro");
    assert.equal(meta.summary.camera, "Apple iPhone 16 Pro");
    assert.equal(meta.summary.lens, "iPhone 16 Pro back triple camera 6.765mm f/1.78");
    assert.equal(meta.summary.dateTaken, "Sep 18, 2025 at 17:42:15 (-07:00)");
    assert.equal(meta.summary.dimensions, "4032 x 3024 px");
    assert.equal(meta.summary.aperture, "f/1.8");
    assert.equal(meta.summary.shutterSpeed, "1/640 s");
    assert.equal(meta.summary.iso, "ISO 80");

    assert.ok(meta.gps);
    assert.ok(Math.abs(meta.gps.latitude - 37.745583) < 0.0001);
    assert.ok(Math.abs(meta.gps.longitude - -119.593611) < 0.0001);
    assert.equal(meta.gps.altitudeMeters, 1218);

    // Lossless scrub
    const scrub = exif.scrubJpegLossless(jpegBytes);
    assert.equal(scrub.verifiedClean, true);
    assert.equal(scrub.preservedIccProfile, true);
    assert.ok(scrub.bytesRemoved > 0);
    assert.equal(scrub.verification.hasGps, false);
    assert.equal(scrub.verification.hasExif, false);
    assert.equal(scrub.verification.hasXmp, false);
    assert.equal(scrub.verification.hasIptc, false);
    assert.equal(scrub.verification.hasApp12, false);
    assert.equal(scrub.verification.hasNonColorApp14, false);
    assert.equal(scrub.verification.hasNonIccApp2, false);
    assert.equal(scrub.verification.hasCom, false);
    assert.equal(scrub.verification.exifTagCount, 0);

    // ICC profile and Adobe APP14 color marker MUST survive intact
    assert.equal(scrub.verification.hasIccProfile, true);
    assert.ok(Buffer.from(scrub.cleanBytes).includes(iccPayload), "Display P3 ICC profile bytes must be preserved");
    assert.ok(
      scrub.preservedSegments.some((s) => s.label === "APP14 (Adobe Color)"),
      "Adobe APP14 color header must be preserved",
    );

    // Removed segment accounting
    const removedLabels = scrub.removedSegments.map((s) => s.label);
    assert.ok(removedLabels.includes("APP1 (EXIF)"));
    assert.ok(removedLabels.includes("APP1 (XMP)"));
    assert.ok(removedLabels.includes("APP2 (Non-ICC Metadata)"));
    assert.ok(removedLabels.includes("APP12 (Picture Info)"));
    assert.ok(removedLabels.includes("APP13 (IPTC)"));
    assert.ok(removedLabels.includes("APP14 (Non-Color Metadata)"));
    assert.ok(removedLabels.includes("COM (Comment)"));

    // Byte-for-byte SOS entropy-coded image stream verification
    const cleanSos = findSosSlice(scrub.cleanBytes);
    assert.ok(cleanSos);
    assert.equal(Buffer.compare(Buffer.from(cleanSos), sosAndPayload), 0, "SOS payload must match byte-for-byte");
  });

  it("parses Big-Endian (MM) JPEG EXIF/GPS (Southern/Eastern hemisphere + negative altitude) and scrubs cleanly", () => {
    // Sydney Opera House: 33 deg 51' 24.4" S, 151 deg 12' 55.1" E, Alt -4.5 m (below sea level ref = 1)
    const tiffMM = buildSyntheticTiff({
      le: false,
      make: "Sony",
      model: "ILCE-7RM5",
      lensModel: "FE 35mm F1.4 GM",
      dateTime: "2026:01:12 09:15:00",
      offsetTime: "+11:00",
      latRef: "S",
      latDms: [
        [33, 1],
        [51, 1],
        [244, 10],
      ],
      lonRef: "E",
      lonDms: [
        [151, 1],
        [12, 1],
        [551, 10],
      ],
      altMeters: 4.5,
      altRef: 1,
    });

    const { jpegBytes, sosAndPayload } = buildSyntheticJpeg({
      tiffBytes: tiffMM,
      width: 9504,
      height: 6336,
      includeExtras: true,
    });

    const meta = exif.parseImageMetadata(jpegBytes, "sydney-mm.jpg");
    assert.equal(meta.format, "JPEG");
    assert.equal(meta.tiffEndian, "Big-endian (MM)");
    assert.equal(meta.summary.camera, "Sony ILCE-7RM5");
    assert.equal(meta.summary.lens, "FE 35mm F1.4 GM");
    assert.equal(meta.summary.dateTaken, "Jan 12, 2026 at 09:15:00 (+11:00)");
    assert.equal(meta.summary.dimensions, "9504 x 6336 px");
    assert.ok(meta.gps);
    assert.ok(Math.abs(meta.gps.latitude - -33.856778) < 0.0001);
    assert.ok(Math.abs(meta.gps.longitude - 151.215306) < 0.0001);
    assert.equal(meta.gps.altitudeMeters, -4.5);

    const scrub = exif.scrubJpegLossless(jpegBytes);
    assert.equal(scrub.verifiedClean, true);
    assert.equal(scrub.preservedIccProfile, true);
    const cleanSos = findSosSlice(scrub.cleanBytes);
    assert.ok(cleanSos);
    assert.equal(Buffer.compare(Buffer.from(cleanSos), sosAndPayload), 0);
  });

  it("parses PNG eXIf/tEXt/iTXt/iCCP and WebP EXIF/XMP/ICCP accurately", () => {
    const tiffII = buildSyntheticTiff({
      le: true,
      make: "Fujifilm",
      model: "X100VI",
      lensModel: "Fujinon 23mm f/2",
      dateTime: "2025:11:03 14:20:00",
      offsetTime: "+00:00",
      latRef: "N",
      latDms: [
        [51, 1],
        [30, 1],
        [260, 10],
      ],
      lonRef: "W",
      lonDms: [
        [0, 1],
        [7, 1],
        [390, 10],
      ],
      altMeters: 15,
    });

    const pngBytes = buildSyntheticPng(tiffII);
    const pngMeta = exif.parseImageMetadata(pngBytes, "london.png");
    assert.equal(pngMeta.format, "PNG");
    assert.equal(pngMeta.summary.dimensions, "1920 x 1080 px");
    assert.equal(pngMeta.summary.camera, "Fujifilm X100VI");
    assert.equal(pngMeta.summary.lens, "Fujinon 23mm f/2");
    assert.equal(pngMeta.hasGps, true);
    assert.equal(pngMeta.hasXmp, true);
    assert.equal(pngMeta.hasIccProfile, true);
    assert.equal(pngMeta.canLosslessScrub, false);
    assert.ok(Math.abs(pngMeta.gps.latitude - 51.507222) < 0.0001);

    const tiffMM = buildSyntheticTiff({
      le: false,
      make: "Leica",
      model: "Q3",
      lensModel: "Summilux 28mm f/1.7",
      dateTime: "2025:12:01 11:00:00",
      offsetTime: "+09:00",
      latRef: "N",
      latDms: [
        [35, 1],
        [40, 1],
        [350, 10],
      ],
      lonRef: "E",
      lonDms: [
        [139, 1],
        [46, 1],
        [20, 10],
      ],
      altMeters: 40,
    });

    const webpBytes = buildSyntheticWebp(tiffMM);
    const webpMeta = exif.parseImageMetadata(webpBytes, "tokyo.webp");
    assert.equal(webpMeta.format, "WebP");
    assert.equal(webpMeta.tiffEndian, "Big-endian (MM)");
    assert.equal(webpMeta.summary.dimensions, "2560 x 1440 px");
    assert.equal(webpMeta.summary.camera, "Leica Q3");
    assert.equal(webpMeta.summary.lens, "Summilux 28mm f/1.7");
    assert.equal(webpMeta.hasGps, true);
    assert.equal(webpMeta.hasXmp, true);
    assert.equal(webpMeta.hasIccProfile, true);
    assert.equal(webpMeta.canLosslessScrub, false);
    assert.ok(Math.abs(webpMeta.gps.latitude - 35.676389) < 0.0001);
  });

  it("never mutates original files and auto-increments -clean-2/-clean-3 safely", () => {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-exif-files-"));
    try {
      const tiffII = buildSyntheticTiff({
        le: true,
        make: "Nikon",
        model: "Z8",
        lensModel: "NIKKOR Z 50mm f/1.8 S",
        dateTime: "2025:08:05 18:00:00",
        offsetTime: "-04:00",
        latRef: "N",
        latDms: [
          [40, 1],
          [42, 1],
          [460, 10],
        ],
        lonRef: "W",
        lonDms: [
          [74, 1],
          [0, 1],
          [210, 10],
        ],
        altMeters: 10,
      });

      const { jpegBytes } = buildSyntheticJpeg({ tiffBytes: tiffII });
      const origPath = path.join(workDir, "vacation.JPG");
      fs.writeFileSync(origPath, jpegBytes);
      const origHashBefore = crypto.createHash("sha256").update(fs.readFileSync(origPath)).digest("hex");

      // First scrub -> vacation-clean.JPG
      const first = files.scrubPhotoFile(origPath);
      assert.equal(first.status, "cleaned");
      assert.equal(path.basename(first.outputPath), "vacation-clean.JPG");
      assert.equal(first.result.verifiedClean, true);

      // Second scrub -> vacation-clean-2.JPG
      const second = files.scrubPhotoFile(origPath);
      assert.equal(second.status, "cleaned");
      assert.equal(path.basename(second.outputPath), "vacation-clean-2.JPG");

      // Third scrub -> vacation-clean-3.JPG
      const third = files.scrubPhotoFile(origPath);
      assert.equal(third.status, "cleaned");
      assert.equal(path.basename(third.outputPath), "vacation-clean-3.JPG");

      // Original file MUST remain byte-for-byte identical
      const origHashAfter = crypto.createHash("sha256").update(fs.readFileSync(origPath)).digest("hex");
      assert.equal(origHashAfter, origHashBefore, "Original file must never be mutated");

      // Non-JPEG file should be skipped safely
      const pngPath = path.join(workDir, "graphic.png");
      fs.writeFileSync(pngPath, buildSyntheticPng(tiffII));
      const skippedPng = files.scrubPhotoFile(pngPath);
      assert.equal(skippedPng.status, "skipped");
      assert.equal(fs.existsSync(path.join(workDir, "graphic-clean.png")), false);

      // Directory should be skipped safely
      const skippedDir = files.scrubPhotoFile(workDir);
      assert.equal(skippedDir.status, "skipped");
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  });

  it("contains zero network calls or forbidden network URLs in src/ and zero em-dashes in repo", () => {
    const srcFiles = [];
    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) srcFiles.push(full);
      }
    }
    walk(path.join(REPO_ROOT, "src"));
    assert.ok(srcFiles.length >= 4, "Expected at least 4 TypeScript files in src/");

    const forbiddenNetworkPatterns = [
      /\bfetch\s*\(/,
      /http:\/\//i,
      /https:\/\//i,
      /\bXMLHttpRequest\b/,
      /node:https?\b/,
      /node:net\b/,
      /node:tls\b/,
      /node:dns\b/,
    ];

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      for (const pattern of forbiddenNetworkPatterns) {
        assert.equal(
          pattern.test(content),
          false,
          `Forbidden network pattern ${pattern} matched in ${path.relative(REPO_ROOT, file)}`,
        );
      }
      assert.equal(content.includes("\u2014"), false, `Em-dash found in ${path.relative(REPO_ROOT, file)}`);
      assert.equal(/\bcalm\b/i.test(content), false, `Forbidden word found in ${path.relative(REPO_ROOT, file)}`);
    }

    // Also check top-level metadata & docs for zero em-dashes and zero personal paths
    for (const docFile of ["package.json", "README.md", "LICENSE"]) {
      const content = fs.readFileSync(path.join(REPO_ROOT, docFile), "utf8");
      assert.equal(content.includes("\u2014"), false, `Em-dash found in ${docFile}`);
      assert.equal(/\/Users\//.test(content), false, `Personal path found in ${docFile}`);
      assert.equal(/\bcalm\b/i.test(content), false, `Forbidden word found in ${docFile}`);
    }
  });
});
