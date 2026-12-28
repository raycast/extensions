/**
 * Map a generic video-quality token (the `videoQuality` preference) to a
 * yt-dlp `-f` format selector string for the given output `container`. Any
 * unrecognised quality token resolves to the uncapped best-quality selector.
 *
 * For `mp4` the selector prefers H.264 (avc1) video + AAC (m4a) audio so the
 * chosen streams remux losslessly into a QuickTime-playable mp4 (no re-encode).
 * The filter is on the *codec*, not the container: YouTube ships AV1 and VP9 at
 * the top resolutions (AV1 even inside an mp4 box), and neither plays reliably
 * in QuickTime — so `[ext=mp4]` is not enough, it must be `[vcodec^=avc1]`.
 * H.264 caps at 1080p on YouTube, the accepted tradeoff for "an mp4 that always
 * opens". WebM only holds VP8/VP9/AV1 + Opus/Vorbis, so it prefers WebM streams
 * and falls back to any (merged into mkv by `buildVideoDownloadArgs`). mkv takes
 * any codec, so `--merge-output-format` alone sets the box.
 */
/**
 * The audio streams of the soundtrack the site plays by default. `bestaudio`
 * takes it anyway, since yt-dlp ranks it highest; `worstaudio` takes the
 * lowest-ranked stream, which on a video with dubbed soundtracks is a dub: the
 * smallest file came out in German. Only a video with several soundtracks
 * marks one this way, so for any other the alternative without the filter is
 * the one that matches.
 */
const SITE_DEFAULT_AUDIO = "[language_preference>0]";

const VIDEO_CODECS = [
  { value: "h264", title: "H.264", pattern: /^(avc1|avc3|h264)/ },
  { value: "hevc", title: "HEVC (H.265)", pattern: /^(hev1|hvc1|hevc|h265)/ },
  { value: "vp9", title: "VP9", pattern: /^(vp9|vp09)/ },
  { value: "av1", title: "AV1", pattern: /^(av01|av1)/ },
];

export function videoCodecs(container: string) {
  return VIDEO_CODECS.filter(({ value }) => container !== "webm" || value === "vp9" || value === "av1");
}

export function videoFormatSelector(quality: string, container: string, codec?: string): string {
  const cap = quality === "1080" || quality === "720" || quality === "480" ? `[height<=${quality}]` : "";
  const stem = quality === "smallest" ? "worst" : "best";
  const v = `${stem}video${cap}`;
  // The video stream with the audio stream, each narrowed by a filter. For the
  // smallest file the site's own soundtrack is asked for first (see `SITE_DEFAULT_AUDIO`).
  const merged = (videoFilter: string, audioFilter: string) =>
    (stem === "worst" ? [`${SITE_DEFAULT_AUDIO}${audioFilter}`, audioFilter] : [audioFilter])
      .map((filter) => `${v}${videoFilter}+${stem}audio${filter}`)
      .join("/");
  const preferred = videoCodecs(container).find(({ value }) => value === codec);
  const audio = container === "mp4" ? "[ext=m4a]" : container === "webm" ? "[ext=webm]" : "";
  const automatic = container === "mp4" ? "[vcodec^=avc1]" : container === "webm" ? "[ext=webm]" : "";
  const alternatives: string[] = [];
  if (preferred) {
    const filter = `[vcodec~='${preferred.pattern.source}']`;
    alternatives.push(merged(filter, audio), `${stem}${cap}${filter}`);
    if (audio) alternatives.push(merged(filter, ""));
  }
  if (automatic) alternatives.push(merged(automatic, audio), `${stem}${cap}${automatic}`);
  // Then an mp4 with no codec listed. Instagram lists no codec or height for
  // its H.264 files, only for its VP9 streams, so `?` lets a missing value pass.
  if (container === "mp4") alternatives.push(`${stem}${cap.replace("<=", "<=?")}[ext=mp4][vcodec^=?avc1]`);
  alternatives.push(merged("", ""), `${stem}${cap}`);
  return alternatives.join("/");
}

/**
 * Compose the `format` string consumed by `buildVideoDownloadArgs` from the
 * Section 1 download defaults. Audio downloads become `bestaudio#<audioFormat>`;
 * video downloads become `<quality selector>#<container>`. The `#` separates the
 * download-format selector from the merge container (video) or audio-extract
 * target (audio).
 */
export function composeVideoFormat(o: {
  mediaType: "video" | "audio";
  quality: string;
  container: string;
  codec?: string;
  audioFormat: string;
}): string {
  if (o.mediaType === "audio") {
    return `bestaudio#${o.audioFormat}`;
  }
  return `${videoFormatSelector(o.quality, o.container, o.codec)}#${o.container}`;
}
