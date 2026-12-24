import type { Format, Video } from "../types.js";

// Parses yt-dlp's --dump-json output. Most extractors list the choices in
// `formats`, but some (a podcast episode, say) return one file with its fields
// at the top level and no list. That file becomes the only format, so the rest
// of the code can rely on `formats` being an array.
export function parseVideoInfo(stdout: string): Video {
  const data = JSON.parse(stdout) as Video & Partial<Format>;
  if (Array.isArray(data.formats)) return data;
  if (typeof data.format_id !== "string") return { ...data, formats: [] };
  // yt-dlp leaves a codec unset when it can't name it (an M4A's audio, say).
  // A file always carries a stream, so a missing codec is taken to be present
  // and named after the extension, unless the other one is the only stream.
  const ext = data.ext ?? "";
  const single: Format = {
    format_id: data.format_id,
    vcodec: data.vcodec ?? (data.acodec && data.acodec !== "none" ? "none" : ext),
    acodec: data.acodec ?? ext,
    ext,
    video_ext: data.video_ext ?? "none",
    protocol: data.protocol ?? "",
    filesize: data.filesize,
    filesize_approx: data.filesize_approx,
    resolution: data.resolution ?? (data.vcodec === "none" ? "audio only" : ""),
    tbr: data.tbr ?? null,
    fps: data.fps,
    language: data.language,
    format_note: data.format_note,
    url: data.url,
  };
  return { ...data, formats: [single] };
}
