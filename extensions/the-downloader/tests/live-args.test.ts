// tests/live-args.test.ts
import { describe, it, expect } from "vitest";
import path from "node:path";
import { VideoDownloadArgs, buildVideoDownloadArgs } from "../src/lib/ytdlp";
import { liveTemplateIn } from "../src/lib/live";
import { PROGRESS_TEMPLATE } from "../src/lib/progress";

const rich: VideoDownloadArgs = {
  url: "https://www.youtube.com/watch?v=abc",
  format: "bv*+ba/b#mp4",
  outputTemplate: "/out/%(title)s.%(ext)s",
  ffmpegPath: "/bin/ffmpeg",
  denoPath: "/bin/deno",
  cookiesFromBrowser: "chrome",
  forceIpv4: true,
  embedMetadata: true,
  sponsorCut: "sponsor",
  subtitles: { code: "en", automatic: false, embed: true },
};

const value = (args: string[], flag: string) => args[args.indexOf(flag) + 1];

// What `buildVideoDownloadArgs` gave for these at 9d3ebbb5c, before live recording: a non-live command that changes
// fails here.
const BEFORE_LIVE = {
  rich: [
    "--ignore-config",
    "-o",
    "/out/%(title)s.%(ext)s",
    "--ffmpeg-location",
    "/bin/ffmpeg",
    "--no-playlist",
    "--match-filter",
    "!is_live",
    "--cookies-from-browser",
    "chrome",
    "--force-ipv4",
    "--js-runtimes",
    "deno:/bin/deno",
    "--embed-metadata",
    "--embed-thumbnail",
    "--sponsorblock-remove",
    "sponsor",
    "--format",
    "bv*+ba/b",
    "--merge-output-format",
    "mp4",
    "--sub-langs",
    "en",
    "--sub-format",
    "vtt/srt/best",
    "--embed-subs",
    "--no-quiet",
    "--progress",
    "--newline",
    "--progress-template",
    "download:THE-DOWNLOADER-PROGRESS:%(progress.downloaded_bytes)s:%(progress.total_bytes)s:%(progress.total_bytes_estimate)s:%(progress.speed)s:%(progress.eta)s",
    "--print",
    "after_move:THE-DOWNLOADER-FILEPATH:%(filepath)s",
    "https://www.youtube.com/watch?v=abc",
  ],
  audioClip: [
    "--ignore-config",
    "-o",
    "/out/%(title)s.%(ext)s",
    "--ffmpeg-location",
    "/bin/ffmpeg",
    "--no-playlist",
    "--match-filter",
    "!is_live",
    "--download-sections",
    "*10-20",
    "--force-keyframes-at-cuts",
    "--format",
    "bestaudio/best",
    "--extract-audio",
    "--audio-format",
    "mp3",
    "--audio-quality",
    "0",
    "--no-quiet",
    "--progress",
    "--newline",
    "--progress-template",
    "download:THE-DOWNLOADER-PROGRESS:%(progress.downloaded_bytes)s:%(progress.total_bytes)s:%(progress.total_bytes_estimate)s:%(progress.speed)s:%(progress.eta)s",
    "--print",
    "after_move:THE-DOWNLOADER-FILEPATH:%(filepath)s",
    "https://player.vimeo.com/video/1",
  ],
};

describe("buildVideoDownloadArgs without live", () => {
  it("is the command it was before live recording, byte for byte", () => {
    expect(buildVideoDownloadArgs(rich)).toEqual(BEFORE_LIVE.rich);
    expect(buildVideoDownloadArgs({ ...rich, live: undefined })).toEqual(BEFORE_LIVE.rich);
    expect(
      buildVideoDownloadArgs({
        url: "https://vimeo.com/1",
        format: "bestaudio#mp3",
        outputTemplate: "/out/%(title)s.%(ext)s",
        ffmpegPath: "/bin/ffmpeg",
        clip: { start: 10, end: 20 },
      }),
    ).toEqual(BEFORE_LIVE.audioClip);
  });
});

describe("buildVideoDownloadArgs with live", () => {
  it("records: no live filter, nothing a stream has no use for, the rest as today", () => {
    const args = buildVideoDownloadArgs({
      ...rich,
      clip: { start: 10, end: 20 },
      audioLanguage: undefined,
      live: { maxSeconds: 3600 },
    });
    expect(args).not.toContain("--match-filter");
    expect(args).not.toContain("!is_live");
    for (const flag of [
      "--embed-metadata",
      "--embed-thumbnail",
      "--sponsorblock-remove",
      "--download-sections",
      "--force-keyframes-at-cuts",
      "--embed-subs",
      "--write-subs",
      "--write-auto-subs",
      "--sub-langs",
      "--live-from-start",
      "--wait-for-video",
    ])
      expect(args).not.toContain(flag);
    expect(value(args, "-o")).toBe("/out/%(title)s.%(ext)s");
    expect(value(args, "--ffmpeg-location")).toBe("/bin/ffmpeg");
    expect(value(args, "--cookies-from-browser")).toBe("chrome");
    expect(args).toContain("--force-ipv4");
    expect(value(args, "--js-runtimes")).toBe("deno:/bin/deno");
    expect(value(args, "--format")).toBe("bv*+ba/b");
    expect(value(args, "--merge-output-format")).toBe("mp4");
    expect(value(args, "--print")).toBe("after_move:THE-DOWNLOADER-FILEPATH:%(filepath)s");
    expect(args).toContain("--no-playlist");
    expect(args.at(-1)).toBe("https://www.youtube.com/watch?v=abc");
    // The progress line carries today's fields first, then the fragment ones a from-start recording is measured by.
    expect(value(args, "--progress-template").startsWith(PROGRESS_TEMPLATE + ":")).toBe(true);
    expect(value(args, "--progress-template")).toContain("%(info.target_duration)s");
  });

  it("asks for the stream's start and for waiting as told", () => {
    const args = buildVideoDownloadArgs({ ...rich, live: { fromStart: true, wait: { min: 120, max: 300 } } });
    expect(args).toContain("--live-from-start");
    expect(value(args, "--wait-for-video")).toBe("120-300");
    expect(args.indexOf("--wait-for-video")).toBeLessThan(args.length - 1);
  });

  it("records audio as the stream is, leaving the conversion to the finishing step", () => {
    const args = buildVideoDownloadArgs({ ...rich, format: "bestaudio#mp3", live: {} });
    expect(value(args, "--format")).toBe("bestaudio/best");
    expect(args).not.toContain("--extract-audio");
    expect(args).not.toContain("--audio-format");
    expect(args).not.toContain("--merge-output-format");
  });

  it("keeps a picked soundtrack", () => {
    const args = buildVideoDownloadArgs({ ...rich, format: "bestaudio#m4a", audioLanguage: "de", live: {} });
    expect(value(args, "--format")).not.toBe("bestaudio/best");
    expect(value(args, "--format")).toContain("de");
  });
});

describe("liveTemplateIn", () => {
  it("names a recording after its start, to the second", () => {
    const at = new Date(2026, 11, 20, 5, 2, 7);
    expect(liveTemplateIn("/out", at)).toBe(
      path.join("/out", "%(fulltitle,title).160B (%(id)s) 2026-12-20 05.02.07.%(ext)s"),
    );
  });
  it("doubles a % in the folder's name", () => {
    const at = new Date(2026, 0, 2, 13, 4, 5);
    expect(liveTemplateIn("/100% Legal", at)).toBe(
      path.join("/100%% Legal", "%(fulltitle,title).160B (%(id)s) 2026-01-02 13.04.05.%(ext)s"),
    );
  });
});
