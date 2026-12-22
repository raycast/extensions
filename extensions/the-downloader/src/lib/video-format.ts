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

export function videoFormatSelector(quality: string, container: string): string {
  const cap = quality === "1080" || quality === "720" || quality === "480" ? `[height<=${quality}]` : "";
  const stem = quality === "smallest" ? "worst" : "best";
  const v = `${stem}video${cap}`;
  // The video stream with the audio stream, each narrowed by a filter. For the
  // smallest file the site's own soundtrack is asked for first (see `SITE_DEFAULT_AUDIO`).
  const merged = (videoFilter: string, audioFilter: string) =>
    (stem === "worst" ? [`${SITE_DEFAULT_AUDIO}${audioFilter}`, audioFilter] : [audioFilter])
      .map((filter) => `${v}${videoFilter}+${stem}audio${filter}`)
      .join("/");
  if (container === "mp4") {
    // H.264+AAC first, then a progressive H.264 file, then a progressive mp4 with no codec listed, then any
    // best streams. Instagram lists no codec or height for its H.264 files, only for its VP9 streams, so
    // `?` lets a missing value pass.
    const unlabelled = `${stem}${cap.replace("<=", "<=?")}[ext=mp4][vcodec^=?avc1]`;
    return `${merged("[vcodec^=avc1]", "[ext=m4a]")}/${stem}${cap}[vcodec^=avc1]/${unlabelled}/${merged("", "")}/${stem}${cap}`;
  }
  if (container === "webm") {
    return `${merged("[ext=webm]", "[ext=webm]")}/${stem}${cap}[ext=webm]/${merged("", "")}/${stem}${cap}`;
  }
  return `${merged("", "")}/${stem}${cap}`;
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
  audioFormat: string;
}): string {
  if (o.mediaType === "audio") {
    return `bestaudio#${o.audioFormat}`;
  }
  return `${videoFormatSelector(o.quality, o.container)}#${o.container}`;
}
