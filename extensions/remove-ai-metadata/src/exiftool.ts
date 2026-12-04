import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// ExifTool by Phil Harvey (https://exiftool.org), as published on npm by
// photostructure/exiftool-vendored.pl. Published npm versions are immutable,
// and the integrity value matches the one npm records in package-lock.json.
export const EXIFTOOL_VERSION = "13.65.0";
const TARBALL = `https://registry.npmjs.org/exiftool-vendored.pl/-/exiftool-vendored.pl-${EXIFTOOL_VERSION}.tgz`;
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
  const digest = `sha512-${createHash("sha512").update(archive).digest("base64")}`;
  if (digest !== INTEGRITY) throw new Error("The downloaded ExifTool failed its integrity check.");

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
