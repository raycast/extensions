import { execFile, execSync } from "child_process";
import { randomUUID } from "crypto";
import fs from "fs-extra";
import os from "os";
import path from "path";
import { promisify } from "util";
import {
  DEFAULT_TEMP_DIR,
  MAX_UNCOMPRESSED_UPLOAD_SIZE,
  MAX_UPLOAD_SIZE,
  RECORDING_FILE_FORMAT,
  RECORDING_SAMPLE_RATE,
  SOX_CONFIG,
} from "../constants";
import { AudioValidationResult, ErrorTypes } from "../types";

const MIN_VALID_FILE_SIZE = 1024; // 1KB

export async function ensureTempDirectory(directory: string = DEFAULT_TEMP_DIR): Promise<string> {
  await fs.ensureDir(directory);
  return directory;
}

export function generateAudioFilename(directory: string = DEFAULT_TEMP_DIR): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(directory, `recording-${timestamp}.${RECORDING_FILE_FORMAT}`);
}

export async function checkSoxInstalled(): Promise<string | null> {
  try {
    // Try multiple ways to find Sox
    const soxPath = execSync(
      `which sox || ([ -f /usr/bin/sox ] && echo /usr/bin/sox) || ([ -f /usr/local/bin/sox ] && echo /usr/local/bin/sox) || ([ -f /opt/homebrew/bin/sox ] && echo /opt/homebrew/bin/sox)`,
      { encoding: "utf8" },
    ).trim();

    if (soxPath) {
      console.log("Sox found at:", soxPath);
      return soxPath;
    }
    return null;
  } catch (error) {
    console.error("Sox not found:", error);
    return null;
  }
}

export async function listAudioFiles(directory: string = DEFAULT_TEMP_DIR): Promise<string[]> {
  await ensureTempDirectory(directory);
  const files = await fs.readdir(directory);
  const audioFiles = files
    .filter((file) => file.endsWith(`.${RECORDING_FILE_FORMAT}`))
    .map((file) => path.join(directory, file));
  return audioFiles;
}

export async function validateAudioFile(filePath: string): Promise<AudioValidationResult> {
  try {
    if (!(await fs.pathExists(filePath))) {
      return { isValid: false, error: ErrorTypes.AUDIO_FILE_MISSING };
    }

    const stats = await fs.stat(filePath);
    if (stats.size === 0) {
      return { isValid: false, error: ErrorTypes.AUDIO_FILE_EMPTY };
    }

    if (stats.size < MIN_VALID_FILE_SIZE) {
      return { isValid: false, error: ErrorTypes.AUDIO_FILE_TOO_SMALL };
    }

    const soxPath = await checkSoxInstalled();
    if (soxPath) {
      try {
        execSync(`${soxPath} --i "${filePath}"`, { stdio: "pipe" });
      } catch (error) {
        return {
          isValid: false,
          error: ErrorTypes.AUDIO_FILE_INVALID_FORMAT,
        };
      }
    }

    return { isValid: true };
  } catch (error) {
    return {
      isValid: false,
      error: ErrorTypes.AUDIO_FILE_VALIDATION_ERROR,
    };
  }
}

async function estimateDurationFromFileSize(filePath: string): Promise<number> {
  const { size } = await fs.stat(filePath);
  const sampleRate = RECORDING_SAMPLE_RATE; // Use the constant from our config
  const bytesPerSample = 2; // 16-bit audio = 2 bytes per sample
  return Math.round(size / (sampleRate * bytesPerSample));
}

export async function getAudioDuration(filePath: string): Promise<number> {
  try {
    const soxPath = await checkSoxInstalled();
    if (!soxPath) {
      console.log("Sox not found, falling back to file size estimation");
      return estimateDurationFromFileSize(filePath);
    }

    const stdout = await execSync(`${soxPath} --i -D "${filePath}"`);
    const duration = parseFloat(stdout.toString().trim());

    if (isNaN(duration) || duration <= 0) {
      throw new Error("Invalid duration returned by Sox");
    }

    return Math.round(duration);
  } catch (error) {
    console.error(`Error getting duration for ${filePath}:`, error);

    try {
      return await estimateDurationFromFileSize(filePath);
    } catch (fallbackError) {
      throw new Error(`Failed to get audio duration: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/**
 * Returns the file to upload: the original, or a temporary FLAC copy when the original is too large.
 * The caller must delete the copy.
 */
export async function prepareAudioForUpload(filePath: string): Promise<string> {
  const { size } = await fs.stat(filePath);
  if (size <= MAX_UNCOMPRESSED_UPLOAD_SIZE) return filePath;

  const soxPath = await checkSoxInstalled();
  if (!soxPath) throw new Error(ErrorTypes.SOX_NOT_INSTALLED);

  const compressedPath = path.join(os.tmpdir(), `${randomUUID()}.flac`);
  try {
    // Groq converts audio to 16 kHz mono before transcribing, so this loses no transcription quality
    await promisify(execFile)(soxPath, [
      filePath,
      "-c",
      String(SOX_CONFIG.CHANNELS),
      "-r",
      String(RECORDING_SAMPLE_RATE),
      "-b",
      String(SOX_CONFIG.BIT_DEPTH),
      compressedPath,
    ]);
    return compressedPath;
  } catch (error) {
    console.error(`Error compressing ${filePath}:`, error);
    try {
      await fs.remove(compressedPath);
    } catch (cleanupError) {
      console.error(`Error deleting ${compressedPath}:`, cleanupError);
    }
    if (size <= MAX_UPLOAD_SIZE) return filePath;
    throw new Error(ErrorTypes.AUDIO_COMPRESSION_ERROR);
  }
}

export function buildSoxCommand(outputPath: string): string[] {
  return [
    "-d",
    "-c",
    String(SOX_CONFIG.CHANNELS),
    "-r",
    String(RECORDING_SAMPLE_RATE),
    "-b",
    String(SOX_CONFIG.BIT_DEPTH),
    "-e",
    SOX_CONFIG.ENCODING,
    "-V" + String(SOX_CONFIG.VERBOSE_LEVEL),
    outputPath,
  ];
}
