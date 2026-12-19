import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// ExifTool by Phil Harvey (https://exiftool.org), as published on npm by
// photostructure/exiftool-vendored.pl. Published npm versions are immutable, so
// the author cannot change this tarball. The download must match both pinned
// hashes: SHA256 is the tarball's SHA-256 digest, and INTEGRITY is the SHA-512
// value npm publishes for this version (`npm view exiftool-vendored.pl@13.65.0 dist.integrity`).
export const EXIFTOOL_VERSION = "13.65.0";
const TARBALL = `https://registry.npmjs.org/exiftool-vendored.pl/-/exiftool-vendored.pl-${EXIFTOOL_VERSION}.tgz`;
const SHA256 = "7d9e7ba967b5e06c39a8f56ff2c895eb18e75a37b621bf0c7b0ff9ec12084d0d";
const INTEGRITY = "sha512-EtW2o8ZoysjzHdk/Ag9d1zmuUuHD7YOjB+s30VUpq8PXdCuMZ7iKUJN5eqhOETfUhu3naIhbsvdeT58CTz0LdQ==";

async function exists(path: string) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the path of the ExifTool script, downloading and verifying it into
 * `directory` on first use.
 */
export async function ensureExifTool(directory: string, onDownload?: () => void) {
  const target = join(directory, `exiftool-${EXIFTOOL_VERSION}`);
  const script = join(target, "exiftool");
  if (await exists(script)) return script;

  onDownload?.();
  let response: Response;
  try {
    response = await fetch(TARBALL);
  } catch {
    throw new Error("Could not download ExifTool. Check your internet connection.");
  }
  if (!response.ok) throw new Error(`Could not download ExifTool (HTTP ${response.status}).`);
  const archive = Buffer.from(await response.arrayBuffer());
  const sha256 = createHash("sha256").update(archive).digest("hex");
  const sha512 = `sha512-${createHash("sha512").update(archive).digest("base64")}`;
  if (sha256 !== SHA256 || sha512 !== INTEGRITY) {
    throw new Error("The downloaded ExifTool failed its integrity check.");
  }

  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, ".exiftool-"));
  try {
    const file = join(staging, "exiftool.tgz");
    await writeFile(file, archive);
    await execFileAsync("/usr/bin/tar", ["-xzf", file, "-C", staging, "package/bin/exiftool", "package/bin/lib"]);
    try {
      await rename(join(staging, "package", "bin"), target);
    } catch (error) {
      // Another run may have finished installing the same version first.
      if (!(await exists(script))) throw error;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return script;
}
