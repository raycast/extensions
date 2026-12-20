// tests/media-url.test.ts
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { buildMediaUrlArgs, fetchMediaUrls, formatSelector } from "../src/lib/ytdlp";
import { mediaUrlCopied, mediaUrlFailure, parseMediaUrls } from "../src/lib/media-url";
import { AbortError } from "../src/lib/run";

const FAKE = path.resolve("tests/fixtures/fake-args-ytdlp.mjs");
const SIGNED = "https://rr1---sn-abc.googlevideo.com/videoplayback?expire=1&ip=203.0.113.7&sig=SECRET";

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

describe("buildMediaUrlArgs", () => {
  it("asks as a download would, prints the URLs and downloads nothing", () => {
    const args = buildMediaUrlArgs({
      url: "https://www.youtube.com/watch?v=abc&list=PL1",
      format: "bv*+ba/b#mp4",
      ffmpegPath: "/bin/ffmpeg",
      denoPath: "/bin/deno",
      cookiesFromBrowser: "chrome",
      forceIpv4: true,
      useConfig: false,
    });
    expect(args).toEqual([
      "--ignore-config",
      "--ffmpeg-location",
      "/bin/ffmpeg",
      "--no-playlist",
      "--playlist-items",
      "1",
      "--cookies-from-browser",
      "chrome",
      "--force-ipv4",
      "--js-runtimes",
      "deno:/bin/deno",
      "--format",
      "bv*+ba/b",
      "--simulate",
      "--no-warnings",
      "--print",
      "urls",
      "https://www.youtube.com/watch?v=abc&list=PL1",
    ]);
    expect(buildMediaUrlArgs({ url: "https://vimeo.com/1", format: "bestaudio#mp3", useConfig: true })).toEqual([
      "--no-playlist",
      "--playlist-items",
      "1",
      "--format",
      "bestaudio/best",
      "--simulate",
      "--no-warnings",
      "--print",
      "urls",
      // The link as a download gives it to yt-dlp (`ytdlpTarget`).
      "https://player.vimeo.com/video/1",
    ]);
  });

  it("takes the soundtrack picked, as the download's selector does", () => {
    const args = buildMediaUrlArgs({ url: "https://vimeo.com/1", format: "bestaudio#m4a", audioLanguage: "de" });
    expect(args[args.indexOf("--format") + 1]).toBe(formatSelector("bestaudio#m4a", "de"));
    expect(formatSelector("bestaudio#m4a", "de")).toContain("de");
    expect(formatSelector("137+140#mp4")).toBe("137+140");
  });
});

describe("parseMediaUrls", () => {
  it("keeps http(s) URLs only, in order, once each", () => {
    expect(
      parseMediaUrls(
        `[debug] x\n${SIGNED}\r\nhttps://a.example/audio?sig=2\nftp://x/y\nfile:///etc/passwd\nNA\n\n${SIGNED}\n`,
      ),
    ).toEqual([SIGNED, "https://a.example/audio?sig=2"]);
    expect(parseMediaUrls("")).toEqual([]);
  });
});

describe("mediaUrlCopied", () => {
  it("words one URL, and two for video and audio", () => {
    expect(mediaUrlCopied(1)).toEqual({ title: "Media URL Copied" });
    expect(mediaUrlCopied(2)).toEqual({
      title: "2 Media URLs Copied",
      message: "Video and audio are separate at this quality.",
    });
    expect(mediaUrlCopied(3).title).toBe("3 Media URLs Copied");
  });
});

describe("mediaUrlFailure", () => {
  it("keeps yt-dlp's error and cuts every link to its host", () => {
    const error = Object.assign(new Error(`Command failed with exit code 1: yt-dlp --print urls ${SIGNED}`), {
      stderr: `WARNING: retrying ${SIGNED}\nERROR: unable to download video data: HTTP Error 403: Forbidden (${SIGNED})`,
      exitCode: 1,
    });
    const failure = mediaUrlFailure(error);
    expect(failure.message).toBe(
      "ERROR: unable to download video data: HTTP Error 403: Forbidden (https://rr1---sn-abc.googlevideo.com/…",
    );
    expect(failure.message).not.toContain("sig=");
    expect(failure.message).not.toContain("203.0.113.7");
    expect(mediaUrlFailure(Object.assign(new Error(`failed ${SIGNED}`), { exitCode: 2 })).message).not.toContain(
      "SECRET",
    );
    const abort = new AbortError();
    expect(mediaUrlFailure(abort)).toBe(abort);
  });
});

describe("fetchMediaUrls", () => {
  it("returns what yt-dlp printed for the format", async () => {
    process.env.FAKE_STDOUT = `${SIGNED}\nhttps://a.example/audio?sig=2`;
    await expect(fetchMediaUrls(FAKE, { url: "https://vimeo.com/1", format: "b#mp4", timeoutMs: 10_000 })).resolves.toEqual(
      [SIGNED, "https://a.example/audio?sig=2"],
    );
  });

  it("fails with a clean error, and with none when nothing was printed", async () => {
    process.env.FAKE_STDERR = `ERROR: [youtube] abc: Sign in to confirm you're not a bot. ${SIGNED}`;
    process.env.FAKE_EXIT = "1";
    const error = await fetchMediaUrls(FAKE, { url: "https://vimeo.com/1", format: "b#mp4", timeoutMs: 10_000 }).catch(
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/^ERROR: \[youtube\] abc: Sign in to confirm/);
    expect((error as Error).message).not.toContain("SECRET");
    delete process.env.FAKE_STDERR;
    delete process.env.FAKE_EXIT;
    process.env.FAKE_STDOUT = "NA";
    await expect(fetchMediaUrls(FAKE, { url: "https://vimeo.com/1", format: "b#mp4" })).rejects.toThrow(
      "yt-dlp gave no media URL for this choice.",
    );
  });

  it("is cancelled by its signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      fetchMediaUrls(FAKE, { url: "https://vimeo.com/1", format: "b#mp4", signal: controller.signal }),
    ).rejects.toBeInstanceOf(AbortError);
  });
});
