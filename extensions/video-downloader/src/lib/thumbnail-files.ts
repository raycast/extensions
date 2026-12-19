import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execa } from "execa";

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
