import { execa } from "execa";
import { codecName } from "./codec-names.js";
import { isWebUrl } from "./history-labels.js";
import { toOutputTemplateText } from "./output-name.js";

// A video's codec, by the name the format list shows, and its height.
export type VideoVariant = { codec?: string; height?: number };

// ffprobe's arguments for a saved file (file protocol only) or a site's
// download address (the web only), or undefined for an address that isn't a
// web URL: the format list is the site's, so it may name any protocol.
export function probeArgs(input: string, remote: boolean): string[] | undefined {
  if (remote && !isWebUrl(input)) return undefined;
  const protocols = remote ? "http,https,tls,tcp" : "file";
  return [
    ...["-v", "error", "-protocol_whitelist", protocols],
    ...["-select_streams", "v:0", "-show_entries", "stream=codec_name,height", "-of", "json"],
    ...["-i", input],
  ];
}

// The codec and height of the first video stream in a saved file or at a
// download address, or undefined when ffprobe can't read one in time.
export async function probeVideo(
  ffprobePath: string,
  input: string,
  remote = false,
): Promise<VideoVariant | undefined> {
  const args = probeArgs(input, remote);
  if (!args) return undefined;
  try {
    const { stdout } = await execa(ffprobePath, args, { timeout: 5_000 });
    const stream = (JSON.parse(stdout) as { streams?: { codec_name?: string; height?: number }[] }).streams?.[0];
    if (!stream) return undefined;
    return {
      codec: codecName(stream.codec_name),
      height: stream.height,
    };
  } catch {
    return undefined;
  }
}

// What goes after a video's plain file name when a file is already saved
// under it. The same codec and height keep the plain name, so yt-dlp finds the
// file and the download counts as done. Anything else, an unknown codec
// included, gets its own name: the codec decides whether QuickTime can play it.
// Without a codec or a height, the format ID keeps two picks apart.
export function variantSuffix(picked: VideoVariant & { formatId?: string }, saved: VideoVariant | undefined): string {
  if (!saved) return "";
  if (picked.codec && picked.codec === saved.codec && picked.height === saved.height) return "";
  const unsure = !picked.codec || !picked.height;
  const label = [picked.height && `${picked.height}p`, picked.codec, unsure && picked.formatId]
    .filter(Boolean)
    .join(" ");
  // Both come into yt-dlp's -o template; an unknown codec is the site's own tag.
  return ` [${toOutputTemplateText(label || (picked.formatId ?? "other"))}]`;
}
