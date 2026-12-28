import { resolutionOf } from "./estimate.js";
import { formatBytes } from "./format.js";
import { videoCodecs } from "./video-format.js";
import { Video } from "../types.js";

// Formatting for the media preview and the form's details line.

const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });

// yt-dlp's extractor keys (`Youtube`, `YoutubeTab`, `TwitchVod`) as the sites spell themselves.
const SITE_NAMES: Record<string, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  twitter: "X",
  twitch: "Twitch",
  vimeo: "Vimeo",
  dailymotion: "Dailymotion",
  bilibili: "Bilibili",
  facebook: "Facebook",
  soundcloud: "SoundCloud",
  streamable: "Streamable",
  instagram: "Instagram",
};

/** The site's own name for a yt-dlp extractor key, or undefined when it isn't one we know. */
export function knownSiteName(extractorKey: string | null | undefined): string | undefined {
  const key = (extractorKey ?? "").toLowerCase();
  const known = key ? Object.keys(SITE_NAMES).find((k) => key.startsWith(k)) : undefined;
  return known ? SITE_NAMES[known] : undefined;
}

/** `Youtube` → `YouTube`; a key we don't know is shown as yt-dlp gives it. */
export function siteName(extractorKey: string | null | undefined): string | undefined {
  return knownSiteName(extractorKey) ?? (extractorKey || undefined);
}

export function formatCount(value: number | null | undefined): string | undefined {
  return typeof value === "number" && value >= 0 ? compact.format(value) : undefined;
}

/** `20260903` → a localized date, or undefined when the extractor didn't give one. */
export function formatUploadDate(value: string | null | undefined): string | undefined {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value ?? "");
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString(undefined, { dateStyle: "medium" });
}

/** Common name for a height, e.g. 2160 → "4K". */
export function qualityName(height: number | undefined): string | undefined {
  if (!height) return undefined;
  if (height >= 4320) return "8K";
  if (height >= 2160) return "4K";
  if (height >= 1440) return "1440p";
  return `${height}p`;
}

/** True for a track the site plays only a part of without a subscription (SoundCloud Go+): that part is all there is. */
export function isPreviewOnly(video: Video): boolean {
  return !!video.formats?.length && video.formats.every((f) => /(?:^|_)preview$/.test(f.format_id ?? ""));
}

function codecName(vcodec: string): string {
  const known = videoCodecs("mkv").find(({ pattern }) => pattern.test(vcodec));
  return known ? known.title.replace(/ \(.*\)$/, "") : vcodec.split(".")[0] || "—";
}

/** One row per distinct resolution / frame rate / codec, best first. */
export function formatRows(video: Video, limit = 10): string[][] {
  const rows = new Map<string, string[]>();
  for (const f of [...(video.formats ?? [])].reverse()) {
    if (!f.vcodec || f.vcodec === "none") continue;
    const height = resolutionOf(f);
    const fps = f.fps ? String(Math.round(f.fps)) : "";
    const codec = codecName(f.vcodec);
    const key = `${height}-${fps}-${codec}-${f.ext}`;
    const size = f.filesize ?? f.filesize_approx;
    const existing = rows.get(key);
    if (existing) {
      // Same row from another protocol or bitrate: keep the first, but borrow a size if it had none.
      if (existing[4] === "—" && size) existing[4] = formatBytes(size);
      continue;
    }
    if (rows.size >= limit) continue;
    rows.set(key, [
      height ? `${height}p` : f.resolution || "—",
      fps || "—",
      codec,
      f.ext.toUpperCase(),
      size ? formatBytes(size) : "—",
    ]);
  }
  return [...rows.values()];
}
