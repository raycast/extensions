import * as fs from "fs";
import * as path from "path";
import { runFFmpeg } from "./execute";
import { AudioStreamInfo } from "./fileInfo";

export type LoudnessResult = {
  /** Integrated loudness, LUFS */
  integrated: number;
  /** Loudness range, LU */
  lra: number;
  /** dBFS */
  samplePeak: number;
  /** dBTP */
  truePeak: number;
};

export type JobOptions = {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
};

/** An expected outcome to show the user as-is (not a crash). */
export class AudioActionError extends Error {}

function parseDb(value: string | undefined) {
  if (!value) return NaN;
  if (/^-\s*inf/i.test(value)) return -Infinity;
  return Number(value);
}

export function formatDb(value: number, unit: string) {
  if (value === -Infinity) return `-inf ${unit}`;
  if (!Number.isFinite(value)) return "—";
  return `${value.toFixed(1)} ${unit}`;
}

function failure(stderr: string, fallback: string) {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return new Error(lines[lines.length - 1] || fallback);
}

/** EBU R128 measurement of the first audio stream (ebur128 filter). */
export async function measureLoudness(
  filePath: string,
  duration: number,
  { signal, onProgress }: JobOptions = {},
): Promise<LoudnessResult> {
  const { code, stderr } = await runFFmpeg(
    ["-i", filePath, "-map", "0:a:0", "-af", "ebur128=peak=sample+true:framelog=verbose", "-f", "null", "-"],
    { signal, duration, onProgress },
  );
  if (signal?.aborted) throw new Error("Cancelled");
  const summary = stderr.slice(stderr.lastIndexOf("Summary:"));
  if (code !== 0 || !summary.startsWith("Summary:")) {
    throw failure(stderr, "Could not measure loudness");
  }
  return {
    integrated: parseDb(summary.match(/I:\s+(-?\s*[\d.]+|-?\s*inf)/i)?.[1]),
    lra: parseDb(summary.match(/LRA:\s+(-?[\d.]+)/)?.[1]),
    samplePeak: parseDb(summary.match(/Sample peak:\s*\n\s*Peak:\s+(-?\s*[\d.]+|-?\s*inf)/i)?.[1]),
    truePeak: parseDb(summary.match(/True peak:\s*\n\s*Peak:\s+(-?\s*[\d.]+|-?\s*inf)/i)?.[1]),
  };
}

export function loudnessToMarkdown(result: LoudnessResult) {
  return [
    "# Loudness (EBU R128)\n",
    `- Integrated: ${formatDb(result.integrated, "LUFS")}`,
    `- Loudness Range: ${formatDb(result.lra, "LU")}`,
    `- True Peak: ${formatDb(result.truePeak, "dBTP")}`,
    `- Sample Peak: ${formatDb(result.samplePeak, "dBFS")}`,
    "",
  ].join("\n");
}

/**
 * Creates an empty `name_suffix.ext` (or `name_suffix_2.ext` …) exclusively, so the path belongs to
 * this job: another program can't take it in between, and cleanup can only ever remove our own file.
 */
export async function reserveOutputPath(filePath: string, suffix: string) {
  const { dir, name, ext } = path.parse(filePath);
  for (let index = 1; index < 10000; index++) {
    const candidate = path.join(dir, `${name}_${suffix}${index === 1 ? "" : `_${index}`}${ext}`);
    try {
      const handle = await fs.promises.open(candidate, "wx");
      await handle.close();
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error("Could not find a free file name next to the original");
}

const LOSSY_ENCODERS: Record<string, string> = {
  mp3: "libmp3lame",
  aac: "aac",
  vorbis: "libvorbis",
  opus: "libopus",
};

/** Encoder settings that keep the source's codec, bit depth and sample rate. */
function encoderArgs(audio: AudioStreamInfo) {
  const args: string[] = [];
  const codec = audio.codecName;
  if (LOSSY_ENCODERS[codec]) {
    args.push("-c:a", LOSSY_ENCODERS[codec]);
    if (audio.bitRate) args.push("-b:a", String(audio.bitRate));
  } else if (codec) {
    args.push("-c:a", codec);
    if (!codec.startsWith("pcm_") && audio.sampleFmt) {
      // flac/alac would otherwise pick their highest bit depth after float filters
      args.push("-sample_fmt", audio.sampleFmt);
      if (audio.bitsPerRawSample) args.push("-bits_per_raw_sample", String(audio.bitsPerRawSample));
    }
  }
  if (audio.sampleRate) args.push("-ar", String(audio.sampleRate));
  return args;
}

function isSixteenBit(audio: AudioStreamInfo) {
  return /^pcm_[su]16|^pcm_[su]8/.test(audio.codecName) || /^s16|^u8/.test(audio.sampleFmt);
}

/**
 * Writes `filter` applied to the source into a new file next to it, in the same format.
 * Video streams (cover art) and metadata are copied. A failed run leaves no partial file.
 */
export async function writeProcessedAudio({
  filePath,
  audio,
  filter,
  suffix,
  duration,
  signal,
  onProgress,
}: {
  filePath: string;
  audio: AudioStreamInfo;
  filter: string;
  suffix: string;
  duration: number;
} & JobOptions) {
  const outputPath = await reserveOutputPath(filePath, suffix);
  // Dither when going back from float filters to 16-bit/8-bit integer samples
  const chain = isSixteenBit(audio) ? `${filter},aresample=dither_method=triangular_hp` : filter;
  const { code, stderr } = await runFFmpeg(
    [
      "-i",
      filePath,
      "-map",
      "0:a:0",
      "-map",
      "0:v?",
      "-c:v",
      "copy",
      "-map_metadata",
      "0",
      "-af",
      chain,
      ...encoderArgs(audio),
      // -y only replaces the empty file this job just reserved
      "-y",
      outputPath,
    ],
    { signal, duration, onProgress },
  );
  if (code !== 0 || signal?.aborted) {
    await fs.promises.rm(outputPath, { force: true }); // our own reserved/partial file
    if (signal?.aborted) throw new Error("Cancelled");
    throw failure(stderr, "FFmpeg could not write the file");
  }
  return outputPath;
}

function suffixNumber(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return String(rounded).replace(/\.0$/, "");
}

/** Gain in dB as an ffmpeg volume filter. */
function gainFilter(gainDb: number) {
  return `volume=${gainDb.toFixed(3)}dB`;
}

export type LoudnessNormalizeResult = {
  outputPath: string;
  gainDb: number;
  usedLimiter: boolean;
};

/**
 * Normalizes integrated loudness to `targetLufs`.
 * Linear gain when the true peak stays under `ceilingDb`; otherwise stops, or (when `useLimiter`)
 * runs two-pass loudnorm, which limits peaks.
 */
export async function normalizeLoudness({
  filePath,
  audio,
  measured,
  targetLufs,
  ceilingDb,
  useLimiter,
  signal,
  onProgress,
}: {
  filePath: string;
  audio: AudioStreamInfo;
  measured: LoudnessResult;
  targetLufs: number;
  ceilingDb: number;
  useLimiter: boolean;
} & JobOptions): Promise<LoudnessNormalizeResult> {
  // ebur128 reports -70 LUFS (its absolute gate) for silence or near-silence
  if (!Number.isFinite(measured.integrated) || measured.integrated <= -69.9) {
    throw new AudioActionError("The file is silent or below -70 LUFS, so there is no loudness to normalize.");
  }
  const gainDb = targetLufs - measured.integrated;
  const suffix = `${suffixNumber(targetLufs)}LUFS`;
  const peakAfterGain = measured.truePeak + gainDb;
  const peaksFit = peakAfterGain <= ceilingDb + 0.05;

  // Nothing to do only when both the loudness and the peak ceiling are already met
  if (Math.abs(gainDb) < 0.05 && peaksFit) {
    throw new AudioActionError(
      `Already at ${formatDb(measured.integrated, "LUFS")} with true peak ${formatDb(measured.truePeak, "dBTP")}, no file written.`,
    );
  }

  if (peaksFit) {
    const outputPath = await writeProcessedAudio({
      filePath,
      audio,
      filter: gainFilter(gainDb),
      suffix,
      duration: audio.duration,
      signal,
      onProgress,
    });
    return { outputPath, gainDb, usedLimiter: false };
  }

  if (!useLimiter && Math.abs(gainDb) < 0.05) {
    throw new AudioActionError(
      `Already at ${formatDb(measured.integrated, "LUFS")}, but the true peak (${formatDb(measured.truePeak, "dBTP")}) ` +
        `is over the ceiling (${formatDb(ceilingDb, "dBTP")}). Choose "Use Limiter" or lower the target.`,
    );
  }

  if (!useLimiter) {
    throw new AudioActionError(
      `Reaching ${formatDb(targetLufs, "LUFS")} needs ${gainDb > 0 ? "+" : ""}${gainDb.toFixed(1)} dB, ` +
        `which puts the true peak at ${formatDb(peakAfterGain, "dBTP")} (ceiling ${formatDb(ceilingDb, "dBTP")}). ` +
        `Lower the target or choose "Use Limiter".`,
    );
  }

  // loudnorm's own limits (I: -70…-5, TP: -9…0)
  if (targetLufs > -5 || ceilingDb < -9) {
    throw new AudioActionError(
      "The limiter supports targets from -70 to -5 LUFS and ceilings from -9 to 0 dBTP. Change the values or use plain gain.",
    );
  }

  // Pass 1: loudnorm's own measurement, needed for an accurate pass 2.
  const base = `loudnorm=I=${targetLufs}:TP=${ceilingDb}:LRA=50`;
  const pass1 = await runFFmpeg(
    ["-i", filePath, "-map", "0:a:0", "-af", `${base}:print_format=json`, "-f", "null", "-"],
    {
      signal,
      duration: audio.duration,
      onProgress: (fraction) => onProgress?.(fraction / 2),
    },
  );
  if (signal?.aborted) throw new Error("Cancelled");
  const json = pass1.stderr.slice(pass1.stderr.lastIndexOf("{"), pass1.stderr.lastIndexOf("}") + 1);
  let stats: Record<string, string>;
  try {
    stats = JSON.parse(json);
  } catch {
    throw failure(pass1.stderr, "loudnorm measurement failed");
  }
  const pass2 =
    `${base}:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}` +
    `:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;
  const outputPath = await writeProcessedAudio({
    filePath,
    audio,
    filter: pass2,
    suffix,
    duration: audio.duration,
    signal,
    onProgress: (fraction) => onProgress?.(0.5 + fraction / 2),
  });
  return { outputPath, gainDb, usedLimiter: true };
}

/** Linear gain so the sample or true peak lands on `targetDb`. */
export async function normalizePeak({
  filePath,
  audio,
  measured,
  targetDb,
  peakType,
  signal,
  onProgress,
}: {
  filePath: string;
  audio: AudioStreamInfo;
  measured: LoudnessResult;
  targetDb: number;
  peakType: "sample" | "true";
} & JobOptions) {
  const peak = peakType === "true" ? measured.truePeak : measured.samplePeak;
  if (!Number.isFinite(peak)) {
    throw new AudioActionError("The file is silent, so there is no peak to normalize.");
  }
  const gainDb = targetDb - peak;
  if (Math.abs(gainDb) < 0.05) {
    throw new AudioActionError(
      `Peak is already at ${formatDb(peak, peakType === "true" ? "dBTP" : "dBFS")}, no file written.`,
    );
  }
  const outputPath = await writeProcessedAudio({
    filePath,
    audio,
    filter: gainFilter(gainDb),
    suffix: `peak${suffixNumber(targetDb)}dB`,
    duration: audio.duration,
    signal,
    onProgress,
  });
  return { outputPath, gainDb };
}

type SilenceRange = { start: number; end: number | null };

/** Silence ranges below `thresholdDb` (all channels), plus the decoded duration. */
async function detectSilence(filePath: string, thresholdDb: number, duration: number, options: JobOptions) {
  let decodedDuration = 0;
  const { code, stderr } = await runFFmpeg(
    ["-i", filePath, "-map", "0:a:0", "-af", `silencedetect=noise=${thresholdDb}dB:d=0.005`, "-f", "null", "-"],
    {
      signal: options.signal,
      duration,
      onProgress: (fraction) => {
        decodedDuration = Math.max(decodedDuration, fraction * duration);
        options.onProgress?.(fraction);
      },
    },
  );
  if (options.signal?.aborted) throw new Error("Cancelled");
  if (code !== 0) throw failure(stderr, "Silence detection failed");
  const ranges: SilenceRange[] = [];
  for (const line of stderr.split("\n")) {
    const start = line.match(/silence_start:\s*(-?[\d.]+)/);
    const end = line.match(/silence_end:\s*(-?[\d.]+)/);
    if (start) ranges.push({ start: Math.max(0, Number(start[1])), end: null });
    if (end && ranges.length) ranges[ranges.length - 1].end = Number(end[1]);
  }
  return ranges;
}

export async function trimSilence({
  filePath,
  audio,
  thresholdDb,
  where,
  keepMs,
  signal,
  onProgress,
}: {
  filePath: string;
  audio: AudioStreamInfo;
  thresholdDb: number;
  where: "both" | "start" | "end";
  keepMs: number;
} & JobOptions) {
  const duration = audio.duration;
  const ranges = await detectSilence(filePath, thresholdDb, duration, {
    signal,
    onProgress: (fraction) => onProgress?.(fraction / 2),
  });
  const tolerance = 0.01;
  const first = ranges[0];
  const last = ranges[ranges.length - 1];

  if (first && first.start <= tolerance && (first.end === null || first.end >= duration - tolerance)) {
    throw new AudioActionError(`The whole file is below ${thresholdDb} dBFS.`);
  }

  const keep = keepMs / 1000;
  let start = 0;
  let end = duration;
  if (where !== "end" && first && first.start <= tolerance && first.end !== null) {
    start = Math.max(0, first.end - keep);
  }
  if (where !== "start" && last && (last.end === null || last.end >= duration - tolerance)) {
    end = Math.min(duration, last.start + keep);
  }
  const cutStart = start;
  const cutEnd = duration - end;
  if (cutStart < 0.001 && cutEnd < 0.001) {
    throw new AudioActionError(
      `No silence below ${thresholdDb} dBFS at the ${where === "both" ? "start or end" : where}.`,
    );
  }

  const trims = [`start=${start.toFixed(6)}`];
  if (cutEnd >= 0.001) trims.push(`end=${end.toFixed(6)}`);
  const outputPath = await writeProcessedAudio({
    filePath,
    audio,
    filter: `atrim=${trims.join(":")},asetpts=PTS-STARTPTS`,
    suffix: "trimmed",
    duration: end - start,
    signal,
    onProgress: (fraction) => onProgress?.(0.5 + fraction / 2),
  });
  return { outputPath, cutStart, cutEnd };
}
