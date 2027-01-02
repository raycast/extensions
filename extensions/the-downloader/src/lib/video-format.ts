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

/**
 * The filters that keep a video stream to `quality`, one of which it has to pass. A quality is counted on the shorter
 * side, as sites name it: 720p of a vertical video is 720x1280, which its height alone would refuse.
 */
function qualityFilters(quality: string): string[] {
  if (quality !== "1080" && quality !== "720" && quality !== "480") return [""];
  return [`[aspect_ratio<1][width<=${quality}]`, `[height<=${quality}]`];
}

/**
 * Map a generic video-quality token (the `videoQuality` preference) to a
 * yt-dlp `-f` format selector string for the given output `container`. Any
 * unrecognised quality token resolves to the uncapped best-quality selector. A
 * site with nothing within the quality gives its smallest instead.
 *
 * For `mp4` the selector prefers H.264 (avc1) video + AAC (m4a) audio so the
 * chosen streams remux losslessly into a QuickTime-playable mp4 (no re-encode).
 * The filter is on the *codec*, not the container: YouTube ships AV1 and VP9 at
 * the top resolutions (AV1 even inside an mp4 box), and neither plays reliably
 * in QuickTime — so `[ext=mp4]` is not enough, the codec has to be asked for.
 * H.264 caps at 1080p on YouTube, the accepted tradeoff for "an mp4 that always
 * opens". WebM only holds VP8/VP9/AV1 + Opus/Vorbis, so it prefers WebM streams
 * and falls back to any (merged into mkv by `buildVideoDownloadArgs`). mkv takes
 * any codec, so `--merge-output-format` alone sets the box.
 */
export function videoFormatSelector(quality: string, container: string, codec?: string): string {
  const caps = qualityFilters(quality);
  const capped = caps.length > 1;
  const stem = quality === "smallest" ? "worst" : "best";
  const alternatives = selectorAlternatives(stem, caps, container, codec);
  // A site with nothing that small: its smallest instead of no video at all. A stream that doesn't tell its size comes
  // last.
  if (capped) {
    alternatives.push(
      ...selectorAlternatives("worst", ["[height>0]"], container, codec, "best"),
      "bestvideo+bestaudio/best",
    );
  }
  return alternatives.join("/");
}

/** The picture alone (or with sound, where the site has nothing else) within `quality`, for a GIF. */
export function videoOnlySelector(quality: string): string {
  const caps = qualityFilters(quality);
  return [
    ...caps.map((cap) => `bestvideo${cap}`),
    ...caps.map((cap) => `best${cap}`),
    "worstvideo[height>0]/worst[height>0]/bestvideo/best",
  ].join("/");
}

/** `videoFormatSelector`'s choices in order, for the streams that pass one of `caps`. */
function selectorAlternatives(
  stem: "best" | "worst",
  caps: string[],
  container: string,
  codec: string | undefined,
  audioStem = stem,
): string[] {
  // The video stream with the audio stream, each narrowed by a filter. For the
  // smallest file the site's own soundtrack is asked for first (see `SITE_DEFAULT_AUDIO`).
  const merged = (videoFilter: string, audioFilter: string) =>
    caps
      .flatMap((cap) =>
        (audioStem === "worst" ? [`${SITE_DEFAULT_AUDIO}${audioFilter}`, audioFilter] : [audioFilter]).map(
          (filter) => `${stem}video${cap}${videoFilter}+${audioStem}audio${filter}`,
        ),
      )
      .join("/");
  const single = (filter: string) => caps.map((cap) => `${stem}${cap}${filter}`).join("/");
  const preferred = videoCodecs(container).find(({ value }) => value === codec);
  const audio = container === "mp4" ? "[ext=m4a]" : container === "webm" ? "[ext=webm]" : "";
  // By every name sites give it: TikTok says h264, and its larger files are HEVC, which many players can't open.
  const h264 = `[vcodec~='${VIDEO_CODECS[0].pattern.source}']`;
  const automatic = container === "mp4" ? h264 : container === "webm" ? "[ext=webm]" : "";
  const alternatives: string[] = [];
  if (preferred) {
    const filter = `[vcodec~='${preferred.pattern.source}']`;
    alternatives.push(merged(filter, audio), single(filter));
    if (audio) alternatives.push(merged(filter, ""));
  }
  if (automatic) alternatives.push(merged(automatic, audio), single(automatic));
  // Then an mp4 with no codec listed. Instagram lists no codec or height for
  // its H.264 files, only for its VP9 streams, so `?` lets a missing value pass.
  // Not for a playlist of segments, which without a height is one yt-dlp couldn't read (some of Loom's are empty).
  if (container === "mp4") {
    const unlabelled = "[ext=mp4][vcodec^=?avc1]";
    for (const cap of caps) {
      alternatives.push(
        cap.includes("[height<=")
          ? `${stem}${cap.replace("<=", "<=?")}${unlabelled}[protocol!*=?m3u8]`
          : `${stem}${cap}${unlabelled}`,
      );
    }
  }
  alternatives.push(merged("", ""), single(""));
  return alternatives;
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
