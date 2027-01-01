// One table for yt-dlp's codec tags ("avc1.64001f", "h264") and ffprobe's
// codec names ("h264"), so a saved file and a listed format compare equal.
const codecNames: Record<string, string> = {
  avc1: "H.264",
  h264: "H.264",
  hev1: "HEVC",
  hvc1: "HEVC",
  hevc: "HEVC",
  h265: "HEVC",
  vp09: "VP9",
  vp9: "VP9",
  av01: "AV1",
  av1: "AV1",
  mp4a: "AAC",
  opus: "Opus",
  vorbis: "Vorbis",
};

// A codec's display name, or undefined when there is none. A single-file page's
// format carries its extension as the codec, which names nothing.
export function codecName(tag: string | null | undefined, ext?: string): string | undefined {
  const codec = tag?.split(".")[0];
  if (!codec || codec === "none" || codec === ext) return undefined;
  return codecNames[codec] ?? codec;
}
