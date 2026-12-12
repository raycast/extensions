import { createHash } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { cacheDirForPreviewImage } from "../fs";
import { executeFFmpegCommandAsync } from "./execute";

/**
 * Creates (or reuses) a JPEG of the first video frame.
 * The cache key comes from path + size + modification time, so the file itself is never read just to hash it.
 * Resolves with the image path, or null when no preview could be made.
 */
export async function generatePreviewImage({
  filePath,
  size,
  mtimeMs,
  signal,
}: {
  filePath: string;
  size: number;
  mtimeMs: number;
  signal?: AbortSignal;
}): Promise<string | null> {
  const key = createHash("md5").update(`${filePath}:${size}:${mtimeMs}`).digest("hex");
  const previewImageFilePath = path.join(cacheDirForPreviewImage, `${key}.jpg`);

  if (fs.existsSync(previewImageFilePath)) {
    return previewImageFilePath;
  }

  const code = await executeFFmpegCommandAsync({
    args: [
      "-v",
      "error",
      "-y",
      "-i",
      filePath,
      "-map",
      "0:v:0",
      "-vf",
      "select=eq(n\\,0)",
      "-q:v",
      "50",
      "-frames:v",
      "1",
      previewImageFilePath,
    ],
    signal,
  });

  return code === 0 && fs.existsSync(previewImageFilePath) ? previewImageFilePath : null;
}

export type AudioPreviewKind = "waveform" | "spectrogram";

const AUDIO_PREVIEW_FILTERS: Record<AudioPreviewKind, string> = {
  // Neutral gray reads on both light and dark themes; transparent background
  waveform: "showwavespic=s=1600x400:split_channels=1:colors=0x8E8E93|0x8E8E93:filter=peak",
  spectrogram: "showspectrumpic=s=1600x500:legend=0:fscale=log:color=intensity:mode=combined",
};

/** Waveform or spectrogram PNG of the first audio stream, cached like the video preview. */
export async function generateAudioPreviewImage({
  filePath,
  size,
  mtimeMs,
  kind,
  signal,
}: {
  filePath: string;
  size: number;
  mtimeMs: number;
  kind: AudioPreviewKind;
  signal?: AbortSignal;
}): Promise<string | null> {
  const key = createHash("md5").update(`${kind}:${filePath}:${size}:${mtimeMs}`).digest("hex");
  const imagePath = path.join(cacheDirForPreviewImage, `${key}.png`);
  if (fs.existsSync(imagePath)) {
    return imagePath;
  }
  const code = await executeFFmpegCommandAsync({
    args: [
      "-v",
      "error",
      "-y",
      "-i",
      filePath,
      "-filter_complex",
      `[0:a:0]${AUDIO_PREVIEW_FILTERS[kind]}`,
      "-frames:v",
      "1",
      imagePath,
    ],
    signal,
  });
  return code === 0 && fs.existsSync(imagePath) ? imagePath : null;
}
