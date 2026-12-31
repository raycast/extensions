import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { orientation } from "exifr";
import { BusyError } from "../api/errors";
import { stripPhotoMetadata } from "./png";

const execute = promisify(execFile);
const run = (tool: string, args: string[]) => execute(tool, args, { timeout: 20_000 });

const DISPLAY = { width: 72, height: 16 };
const MAX_INPUT_BYTES = 50 * 1024 * 1024;
const MAX_ANIMATION_BYTES = 5 * 1024 * 1024;
const MAX_SOUND_SECONDS = 15;
const SAMPLE_RATE = 44_100;

export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".heic", ".tiff", ".tif", ".bmp", ".webp", ".image"];
export const SOUND_EXTENSIONS = [".wav", ".mp3", ".m4a", ".aac", ".aiff", ".aif", ".caf", ".snd"];
export const ANIMATION_EXTENSIONS = [".anim"];

export interface DeviceFile {
  extension: string;
  data: Buffer;
}

/** Largest size that fits the front display and keeps the aspect ratio. Small images are not enlarged. */
export function fitToDisplay(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, DISPLAY.width / width, DISPLAY.height / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Returns the samples of the `data` chunk of a WAVE file. */
export function extractWaveSamples(wave: Buffer): Buffer {
  if (wave.toString("latin1", 0, 4) !== "RIFF" || wave.toString("latin1", 8, 12) !== "WAVE") {
    throw new BusyError("invalid-input", "The sound file could not be converted.");
  }
  let offset = 12;
  while (offset + 8 <= wave.length) {
    const size = wave.readUInt32LE(offset + 4);
    if (wave.toString("latin1", offset, offset + 4) === "data") {
      return wave.subarray(offset + 8, Math.min(wave.length, offset + 8 + size));
    }
    offset += 8 + size + (size % 2);
  }
  throw new BusyError("invalid-input", "The sound file has no audio.");
}

// sips resizes in stored coordinates before applying rotation and reflection.
const transforms: Record<number, string[]> = {
  2: ["-f", "horizontal"],
  3: ["-r", "180"],
  4: ["-f", "vertical"],
  5: ["-r", "90", "-f", "horizontal"],
  6: ["-r", "90"],
  7: ["-r", "90", "-f", "vertical"],
  8: ["-r", "270"],
};

/** Firmware reads PNG and its own `.image` format only, so macOS `sips` converts and resizes the rest. */
export async function prepareImage(path: string): Promise<DeviceFile> {
  const extension = await checkFile(path, IMAGE_EXTENSIONS, MAX_INPUT_BYTES);
  if (extension === ".image") return { extension, data: await readFile(path) };
  return inTemporaryFolder(async (folder) => {
    const output = join(folder, "image.png");
    try {
      const { stdout } = await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", path]);
      const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
      const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
      if (!width || !height) throw new Error("no size");
      const tag = (await orientation(await readFile(path)).catch(() => undefined)) ?? 1;
      const swap = tag >= 5 && tag <= 8;
      const size = swap ? fitToDisplay(height, width) : fitToDisplay(width, height);
      const resize = ["-z", String(swap ? size.width : size.height), String(swap ? size.height : size.width)];
      await run("/usr/bin/sips", ["-s", "format", "png", ...resize, ...(transforms[tag] ?? []), path, "--out", output]);
      return { extension: ".png", data: stripPhotoMetadata(await readFile(output)) };
    } catch {
      throw new BusyError("invalid-input", "macOS could not read this image. Try a PNG file.");
    }
  });
}

/** A `.snd` file is raw 16-bit mono PCM at 44.1 kHz. macOS `afconvert` makes the samples. */
export async function prepareSound(path: string): Promise<DeviceFile> {
  const extension = await checkFile(path, SOUND_EXTENSIONS, MAX_INPUT_BYTES);
  if (extension === ".snd") return { extension, data: checkSoundLength(await readFile(path)) };
  return inTemporaryFolder(async (folder) => {
    const output = join(folder, "sound.wav");
    try {
      // Checked before the conversion, because a long file can become hundreds of megabytes.
      const { stdout } = await run("/usr/bin/afinfo", [path]);
      if (Number(/estimated duration: ([\d.]+)/.exec(stdout)?.[1]) > MAX_SOUND_SECONDS) throw tooLong();
      await run("/usr/bin/afconvert", ["-f", "WAVE", "-d", `LEI16@${SAMPLE_RATE}`, "-c", "1", path, output]);
    } catch (error) {
      if (error instanceof BusyError) throw error;
      throw new BusyError("invalid-input", "macOS could not read this sound. Try a WAV or MP3 file.");
    }
    return { extension: ".snd", data: checkSoundLength(extractWaveSamples(await readFile(output))) };
  });
}

export async function prepareAnimation(path: string): Promise<DeviceFile> {
  const extension = await checkFile(path, ANIMATION_EXTENSIONS, MAX_ANIMATION_BYTES);
  return { extension, data: await readFile(path) };
}

function checkSoundLength(samples: Buffer): Buffer {
  if (samples.length === 0) throw new BusyError("invalid-input", "The sound file has no audio.");
  if (samples.length > MAX_SOUND_SECONDS * SAMPLE_RATE * 2) throw tooLong();
  return samples;
}

function tooLong(): BusyError {
  return new BusyError("invalid-input", `Use a sound of ${MAX_SOUND_SECONDS} seconds or less.`);
}

async function checkFile(path: string, extensions: string[], maxBytes: number): Promise<string> {
  const extension = extname(path).toLowerCase();
  if (!extensions.includes(extension)) {
    throw new BusyError("invalid-input", `Use one of these file types: ${extensions.join(", ")}.`);
  }
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) throw new BusyError("invalid-input", "The file was not found.");
  if (info.size === 0) throw new BusyError("invalid-input", "The file is empty.");
  if (info.size > maxBytes) {
    throw new BusyError("invalid-input", `The file is larger than ${maxBytes / 1024 / 1024} MB.`);
  }
  return extension;
}

async function inTemporaryFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "busy-control-"));
  try {
    return await work(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
