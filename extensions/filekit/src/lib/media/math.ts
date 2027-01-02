/** Pure helpers for the media toolkit: times, crops, frame picks, palettes and size estimates. */

/** "90", "1:30", "1:02:03.5" or "1m30s" → seconds. Undefined for anything else. */
export function parseTime(text: string): number | undefined {
  const t = text.trim().toLowerCase();
  if (!t) return undefined;
  const units = /^(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+(?:\.\d+)?)m(?!s))?\s*(?:(\d+(?:\.\d+)?)s)?$/.exec(t);
  if (units && (units[1] || units[2] || units[3])) {
    return Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0);
  }
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(t)) return undefined;
  const parts = t.split(":").map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return undefined;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** 83.4 → "1:23", 3725 → "1:02:05". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

/** For names: 83.4 → "1m23s", 5 → "5s". */
export function compactDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}h` : ""}${m ? `${m}m` : ""}${sec || (!h && !m) ? `${sec}s` : ""}`;
}

/** Times (seconds) for `count` evenly spaced frames, avoiding the very first and last instant. */
export function evenFrameTimes(duration: number, count: number): number[] {
  const n = Math.max(1, Math.floor(count));
  return Array.from({ length: n }, (_, i) => Math.round(((duration * (i + 0.5)) / n) * 1000) / 1000);
}

/** One frame every `interval` seconds, starting at 0, at most `limit` frames. */
export function intervalFrameTimes(duration: number, interval: number, limit = 500): number[] {
  const step = Math.max(0.1, interval);
  const times: number[] = [];
  for (let t = 0; t < duration && times.length < limit; t += step) times.push(Math.round(t * 1000) / 1000);
  return times;
}

/** Split points: pieces of `every` seconds, or the given cut points, as [start, end] pairs. */
export function splitRanges(duration: number, opts: { every?: number; cuts?: number[] }): [number, number][] {
  const points = opts.every
    ? Array.from(
        { length: Math.ceil(duration / Math.max(1, opts.every)) - 1 },
        (_, i) => (i + 1) * Math.max(1, opts.every as number),
      )
    : [...new Set(opts.cuts ?? [])].filter((c) => c > 0 && c < duration).sort((a, b) => a - b);
  const edges = [0, ...points, duration];
  return edges
    .slice(0, -1)
    .map((start, i) => [start, edges[i + 1]] as [number, number])
    .filter(([a, b]) => b - a > 0.05);
}

export interface Crop {
  width: number;
  height: number;
  x: number;
  y: number;
}

/** The largest centered crop of a w×h image with the aspect ratio rw:rh. */
export function cropToAspect(w: number, h: number, rw: number, rh: number): Crop {
  const target = rw / rh;
  if (w / h > target) {
    const width = Math.round(h * target);
    return { width, height: h, x: Math.floor((w - width) / 2), y: 0 };
  }
  const height = Math.round(w / target);
  return { width: w, height, x: 0, y: Math.floor((h - height) / 2) };
}

/** "16:9", "4x5", "1.91:1" → [16, 9]. */
export function parseRatio(text: string): [number, number] | undefined {
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:x/×]\s*(\d+(?:\.\d+)?)\s*$/i.exec(text);
  if (!m) return undefined;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a > 0 && b > 0 ? [a, b] : undefined;
}

export interface PaletteColor {
  hex: string;
  share: number;
}

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");

/**
 * The dominant colors of a flat [r, g, b, …] pixel list, by a median-cut variant: the box with the
 * widest channel range is split at that channel's mean (so a large area of one color isn't cut in
 * two) until there are `count` boxes. Most common first.
 */
export function medianCutPalette(pixels: number[], count = 6): PaletteColor[] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i + 2 < pixels.length; i += 3) pts.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
  if (pts.length === 0) return [];
  let boxes: [number, number, number][][] = [pts];
  while (boxes.length < count) {
    let best = -1;
    let bestRange = 0;
    let bestChannel = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (let c = 0; c < 3; c += 1) {
        let lo = 255;
        let hi = 0;
        for (const p of box) {
          lo = Math.min(lo, p[c]);
          hi = Math.max(hi, p[c]);
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          best = i;
          bestChannel = c;
        }
      }
    });
    if (best < 0 || bestRange === 0) break;
    const box = boxes[best];
    const mean = box.reduce((s, p) => s + p[bestChannel], 0) / box.length;
    const low = box.filter((p) => p[bestChannel] < mean);
    const high = box.filter((p) => p[bestChannel] >= mean);
    boxes = [...boxes.slice(0, best), low, high, ...boxes.slice(best + 1)];
  }
  return boxes
    .filter((b) => b.length > 0)
    .map((box) => {
      const avg = [0, 1, 2].map((c) => box.reduce((s, p) => s + p[c], 0) / box.length);
      return { hex: `#${avg.map(hex2).join("")}`.toUpperCase(), share: box.length / pts.length };
    })
    .sort((a, b) => b.share - a.share);
}

/** A rough size estimate for re-encoded video or audio: bits per second × duration. */
export function estimateBytes(bitsPerSecond: number, seconds: number): number {
  return Math.round((bitsPerSecond * seconds) / 8);
}

/** Typical output bit rates of the AVFoundation presets FileKit offers (video + AAC audio). */
export const PRESET_BITRATES: Record<string, number> = {
  AVAssetExportPreset640x480: 1_600_000,
  AVAssetExportPreset960x540: 2_600_000,
  AVAssetExportPreset1280x720: 5_200_000,
  AVAssetExportPreset1920x1080: 10_000_000,
  AVAssetExportPresetHEVC1920x1080: 6_000_000,
  AVAssetExportPresetHEVC3840x2160: 20_000_000,
  AVAssetExportPresetAppleM4A: 256_000,
};
