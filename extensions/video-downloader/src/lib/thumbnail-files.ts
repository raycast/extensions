import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execa } from "execa";

// yt-dlp's audio file extensions. An audio file has no frame to show, whatever
// quality was picked.
export const AUDIO_EXTENSIONS = new Set(
  [
    "mp3 m4a aac opus ogg oga wav flac weba mka aiff aif alac ape f4a f4b m4b m4r spx vorbis wma",
    "3ga ac3 adts au dts isma mp1 mp2 mp4a mpa mpga ra",
  ].flatMap((line) => line.split(" ")),
);

export function isAudioFile(filePath: string): boolean {
  return AUDIO_EXTENSIONS.has(path.extname(filePath).slice(1).toLowerCase());
}

// A picture from the web: YouTube's own, else the artwork stored with the download.
export function remoteThumbnail({ url, thumbnail }: { url: string; thumbnail?: string }): string | undefined {
  return youtubeThumbnail(url) ?? (thumbnail ? markdownImageUrl(thumbnail) : undefined);
}

// The artwork comes from the site and goes into the sidebar's Markdown, so it
// must be a web link with nothing in it that could end the image.
function markdownImageUrl(link: string): string | undefined {
  try {
    const parsed = new URL(link);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    return parsed.href.replaceAll("(", "%28").replaceAll(")", "%29").replaceAll("\\", "%5C");
  } catch {
    return undefined;
  }
}

// YouTube's own thumbnail, from the video ID in the URL.
export function youtubeThumbnail(url: string): string | undefined {
  const id =
    /^(?:https?:\/\/)?(?:(?:[\w-]+\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|(?:live|shorts|embed)\/)|youtu\.be\/)([\w-]{11})/.exec(
      url,
    )?.[1];
  return id && `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
}

export function thumbnailFile(dir: string, downloadId: string): string {
  return path.join(dir, `${downloadId}.jpg`);
}

const FRAME_TIMEOUT_MS = 30_000;
const PARTIAL_SUFFIX = /\.[^.]+\.part$/;

// A thumbnail ffmpeg is still writing, as opposed to one a crash left behind.
function isInProgress(file: string): boolean {
  const stats = fs.statSync(file, { throwIfNoEntry: false });
  return !!stats && Date.now() - stats.mtimeMs < 2 * FRAME_TIMEOUT_MS;
}

// Deletes the thumbnails of downloads that are no longer in the list, and
// unfinished ones left behind.
export function pruneThumbnails(dir: string, downloadIds: string[]): void {
  if (!fs.existsSync(dir)) return;
  const listed = new Set(downloadIds.map((id) => path.basename(thumbnailFile(dir, id))));
  for (const entry of fs.readdirSync(dir)) {
    const file = path.join(dir, entry);
    const thumbnail = entry.replace(PARTIAL_SUFFIX, "");
    if (listed.has(thumbnail) && (entry === thumbnail || isInProgress(file))) continue;
    fs.rmSync(file, { force: true });
  }
}

// Saves a frame from a tenth of the way in, past any fade from black; the
// `thumbnail` filter picks the most typical of the frames that follow.
export async function saveVideoFrame(
  tools: { ffmpegPath: string; ffprobePath: string },
  video: string,
  file: string,
): Promise<void> {
  const { stdout } = await execa(tools.ffprobePath, [
    ...["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0"],
    video,
  ]);
  const start = (Number.parseFloat(stdout) || 0) / 10;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Written under another name first, so a half-written image is never shown. The
  // name is unique because two open views can make the same thumbnail.
  const partial = `${file}.${randomUUID()}.part`;
  try {
    await execa(
      tools.ffmpegPath,
      [
        ...["-nostdin", "-v", "error", "-y", "-ss", String(start), "-i", video, "-map", "0:v:0", "-frames:v", "1"],
        ...["-vf", "thumbnail=50,scale=640:360:force_original_aspect_ratio=decrease"],
        ...["-strict", "unofficial", "-f", "image2", "-c:v", "mjpeg", partial],
      ],
      { timeout: FRAME_TIMEOUT_MS },
    );
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, { force: true });
  }
}
