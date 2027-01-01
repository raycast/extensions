export type Quality = "best" | "2160" | "1440" | "1080" | "720" | "480" | "mp3";

/** Dropdown order. Object.keys(QUALITY_TITLES) can't hold it: integer-like keys sort first. */
export const QUALITIES: readonly Quality[] = ["best", "2160", "1440", "1080", "720", "480", "mp3"];

export const QUALITY_TITLES: Record<Quality, string> = {
  best: "Best available",
  "2160": "Up to 2160p",
  "1440": "Up to 1440p",
  "1080": "Up to 1080p",
  "720": "Up to 720p",
  "480": "Up to 480p",
  mp3: "MP3 (audio only)",
};

export function qualityArgs(quality: Quality, ffmpegPath: string): string[] {
  if (quality === "mp3") {
    return ["--ffmpeg-location", ffmpegPath, "--extract-audio", "--audio-format", "mp3", "--audio-quality", "0"];
  }
  const sort = quality === "best" ? "res,ext,tbr" : `res:${quality},ext,tbr`;
  return ["--ffmpeg-location", ffmpegPath, "-f", "bv*+ba/b", "-S", sort, "--merge-output-format", "mp4/mkv"];
}
