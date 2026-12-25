/* Offline Mac Tools - Non-Destructive Local Photo File Helpers
 * Originals are never modified. Clean copies are written with exclusive file creation.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import {
  ImageMetadata,
  ScrubOptions,
  ScrubResult,
  parseImageMetadata,
  scrubJpegLossless,
} from "./exif";

export const INSPECTABLE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".heif",
  ".avif",
]);

export const SCRUBBABLE_EXTENSIONS = new Set([".jpg", ".jpeg"]);

export interface InspectedPhoto {
  filePath: string;
  fileName: string;
  metadata: ImageMetadata;
}

export interface FileScrubSuccess {
  status: "cleaned";
  originalPath: string;
  outputPath: string;
  fileName: string;
  outputFileName: string;
  result: ScrubResult;
}

export interface FileScrubSkipped {
  status: "skipped";
  originalPath: string;
  fileName: string;
  reason: string;
}

export type FileScrubOutcome = FileScrubSuccess | FileScrubSkipped;

export function isInspectablePath(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return INSPECTABLE_EXTENSIONS.has(ext);
}

export function isScrubbablePath(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return SCRUBBABLE_EXTENSIONS.has(ext);
}

export function resolveCleanOutputPath(originalPath: string): string {
  const parsed = path.parse(originalPath);
  const firstCandidate = path.join(
    parsed.dir,
    `${parsed.name}-clean${parsed.ext}`,
  );
  if (!fs.existsSync(firstCandidate)) {
    return firstCandidate;
  }
  for (let suffix = 2; suffix < 10000; suffix++) {
    const candidate = path.join(
      parsed.dir,
      `${parsed.name}-clean-${suffix}${parsed.ext}`,
    );
    if (!fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Could not allocate an available clean output filename for ${parsed.base}`,
  );
}

export function writeCleanCopy(
  originalPath: string,
  cleanBytes: Uint8Array,
): string {
  const parsed = path.parse(originalPath);
  for (let attempt = 1; attempt < 10000; attempt++) {
    const suffix = attempt === 1 ? "" : `-${attempt}`;
    const candidate = path.join(
      parsed.dir,
      `${parsed.name}-clean${suffix}${parsed.ext}`,
    );
    try {
      const fd = fs.openSync(candidate, "wx");
      try {
        fs.writeFileSync(fd, cleanBytes);
      } finally {
        fs.closeSync(fd);
      }
      return candidate;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST") continue;
      throw err;
    }
  }
  throw new Error(`Could not write a unique clean copy for ${parsed.base}`);
}

export function inspectPhotoFile(filePath: string): InspectedPhoto {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    throw new Error("Path is not a regular file.");
  }
  const buffer = fs.readFileSync(filePath);
  const fileName = path.basename(filePath);
  const metadata = parseImageMetadata(buffer, fileName);
  return {
    filePath,
    fileName,
    metadata,
  };
}

export function scrubPhotoFile(
  filePath: string,
  options?: ScrubOptions,
): FileScrubOutcome {
  const fileName = path.basename(filePath);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return {
      status: "skipped",
      originalPath: filePath,
      fileName,
      reason: "File could not be read",
    };
  }

  if (!stat.isFile()) {
    return {
      status: "skipped",
      originalPath: filePath,
      fileName,
      reason: "Folders are skipped",
    };
  }

  const buffer = fs.readFileSync(filePath);
  const bytes = new Uint8Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return {
      status: "skipped",
      originalPath: filePath,
      fileName,
      reason: "Not a JPEG image (lossless scrubbing supports JPEG)",
    };
  }

  const result = scrubJpegLossless(bytes, options);
  if (!result.verifiedClean) {
    throw new Error(
      "Post-scrub verification failed: metadata remained in clean output.",
    );
  }
  const outputPath = writeCleanCopy(filePath, result.cleanBytes);
  return {
    status: "cleaned",
    originalPath: filePath,
    outputPath,
    fileName,
    outputFileName: path.basename(outputPath),
    result,
  };
}

export function formatPlainTextReport(photo: InspectedPhoto): string {
  const { metadata } = photo;
  const lines: string[] = [];
  lines.push(`File: ${photo.fileName}`);
  lines.push(`Format: ${metadata.format} (${metadata.byteSizeFormatted})`);
  lines.push(
    `Privacy Risk: ${
      metadata.hasGps
        ? "GPS Location Found"
        : metadata.hasAnyMetadata
          ? "No GPS Found (Other Metadata Present)"
          : "No GPS or EXIF Found"
    }`,
  );
  if (metadata.gps) {
    lines.push(`GPS Decimal: ${metadata.gps.decimalFormatted}`);
    lines.push(`GPS DMS: ${metadata.gps.dms}`);
    if (metadata.gps.altitudeMeters !== null) {
      lines.push(`GPS Altitude: ${metadata.gps.altitudeMeters} m`);
    }
  }
  if (metadata.summary.camera) lines.push(`Camera: ${metadata.summary.camera}`);
  if (metadata.summary.lens) lines.push(`Lens: ${metadata.summary.lens}`);
  if (metadata.summary.dateTaken)
    lines.push(`Capture Date: ${metadata.summary.dateTaken}`);
  if (metadata.summary.dimensions)
    lines.push(`Dimensions: ${metadata.summary.dimensions}`);
  if (metadata.metadataKinds.length > 0) {
    lines.push(`Metadata Segments: ${metadata.metadataKinds.join(", ")}`);
  }
  if (metadata.hasIccProfile) {
    lines.push(
      "Color Profile: ICC Profile present (preserved during lossless scrub)",
    );
  }
  return lines.join("\n");
}
