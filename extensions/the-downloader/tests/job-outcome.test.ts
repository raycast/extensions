import { describe, it, expect } from "vitest";
import { describeJobOutcome, downloadsCounted } from "../src/lib/job-outcome";
import type { JobResult, JobSpec } from "../src/lib/jobs/files";
import { errorSummary } from "../src/lib/run";
import { describeVideoOutcome } from "../src/lib/video-outcome";

const titles = { done: "Gallery Downloaded", failed: "Download Failed" };
const pageTitles = { done: "Webpage Saved", failed: "Download Failed" };

function spec<K extends JobSpec["kind"]>(kind: K, extra: object): Extract<JobSpec, { kind: K }> {
  return {
    schema: 1,
    runId: "run-1",
    key: "key-1",
    createdAt: 1,
    init: { kind, url: "https://e.com/x", folder: "/d" },
    notify: false,
    kind,
    ...extra,
  } as Extract<JobSpec, { kind: K }>;
}
const gallery = (extra: object = {}) =>
  spec("gallery", {
    binaryPath: "gallery-dl",
    options: { url: "https://e.com/x", destination: "/d" },
    titles,
    loginHint: "Sign in.",
    ...extra,
  });
const website = (extra: object = {}) =>
  spec("website", {
    url: "https://e.com/x",
    folder: "/d",
    save: { mode: "markdown", localImages: true },
    titles: pageTitles,
    ...extra,
  });
const thumbnail = () =>
  spec("thumbnail", { binaryPath: "yt-dlp", options: { url: "https://e.com/x", outputTemplate: "/d/%(title)s" } });
const transcript = () =>
  spec("transcript", {
    url: "https://e.com/x",
    folder: "/d",
    language: "en",
    tools: { ytdlPath: "yt-dlp", ffmpegPath: "ffmpeg", forceIpv4: false, idleMs: 1000 },
  });

type Result = Pick<JobResult, "outcome" | "savedCount">;
const ok = (value: object): Result => ({ savedCount: 1, outcome: { ok: true, value: value as never } });
const err = (error: object, savedCount = 0): Result => ({ savedCount, outcome: { ok: false, error: error as never } });

const nonVideo = [gallery(), website(), thumbnail(), transcript()];

describe("describeJobOutcome", () => {
  describe.each(nonVideo.map((s) => [s.kind, s] as const))("any kind: %s", (_kind, s) => {
    it("cancels on AbortError", () => {
      expect(describeJobOutcome(s, err({ name: "AbortError", message: "Aborted" }))).toEqual({
        status: "cancelled",
        title: "Cancelled",
      });
    });
    it("says the download was interrupted", () => {
      expect(describeJobOutcome(s, err({ name: "InterruptedError", message: "It stopped." }))).toEqual({
        status: "failed",
        title: "Download Interrupted",
        message: "It stopped.",
      });
    });
    it("asks to wait for a live stream to end", () => {
      expect(describeJobOutcome(s, err({ name: "LiveStreamError", message: "This is a live stream." }))).toEqual({
        status: "failed",
        title: "This is a live stream.",
        message: "Try again once the stream has ended.",
      });
    });
  });

  it("counts a gallery's files", () => {
    expect(describeJobOutcome(gallery(), ok({ files: 12 }))).toEqual({
      status: "done",
      title: "Gallery Downloaded",
      message: "12 files",
    });
  });
  it("fails a gallery that downloaded nothing", () => {
    expect(describeJobOutcome(gallery(), ok({ files: 0 }))).toEqual({
      status: "failed",
      title: "Nothing downloaded",
      message: "gallery-dl found no new files — they may already exist, or the gallery needs a login.",
    });
  });
  it("asks for a login with the command's hint", () => {
    const out = describeJobOutcome(
      gallery({ loginHint: "Sign in to the site in Safari, or change the browser in preferences." }),
      err({ name: "GalleryDownloadError", message: "[instagram][error] Redirect to login page", files: 0 }),
    );
    expect(out).toEqual({
      status: "failed",
      title: "Login Required",
      message: "Sign in to the site in Safari, or change the browser in preferences.",
    });
  });
  it("counts the files a gallery saved before it failed", () => {
    const out = describeJobOutcome(gallery({ titles: { done: "Gallery Downloaded", failed: "Download Failed" } }), {
      savedCount: 3,
      outcome: { ok: false, error: { name: "GalleryDownloadError", message: "HTTP Error 500", files: 3 } },
    });
    expect(out).toMatchObject({ status: "failed", title: "Download Failed" });
    expect(out.message).toMatch(/^3 files saved before the failure\. /);
    expect(out.message).toBe(`3 files saved before the failure. ${errorSummary("HTTP Error 500")}`);
  });
  it("says one file was saved before a gallery failed", () => {
    const out = describeJobOutcome(
      gallery(),
      err({ name: "GalleryDownloadError", message: "HTTP Error 500", files: 1 }),
    );
    expect(out.message).toBe(`1 file saved before the failure. ${errorSummary("HTTP Error 500")}`);
  });
  it("words a gallery failure with nothing saved as the error alone", () => {
    expect(
      describeJobOutcome(
        gallery({ titles: { done: "Downloaded", failed: "Gallery Failed" } }),
        err({ name: "Error", message: "boom" }),
      ),
    ).toEqual({ status: "failed", title: "Gallery Failed", message: errorSummary("boom") });
  });

  it("joins a saved page's notes", () => {
    const out = describeJobOutcome(website({ titles: { done: "Webpage Saved", failed: "Download Failed" } }), {
      savedCount: 1,
      outcome: {
        ok: true,
        value: { filePath: "/d/Note.md", images: { saved: 2, total: 3 }, linked: { saved: 1, total: 1, failed: [] } },
      },
    });
    expect(out).toEqual({
      status: "done",
      title: "Webpage Saved",
      message: "Note.md · 2 of 3 images saved · 1 linked file saved",
      filePath: "/d/Note.md",
    });
  });
  it("adds where an archived page came from", () => {
    const out = describeJobOutcome(
      website(),
      ok({ filePath: "/d/Page.html", archive: { viewUrl: "https://web.archive.org/x", savedOn: "1 May 2024" } }),
    );
    expect(out).toEqual({
      status: "done",
      title: "Webpage Saved",
      message: "Page.html · From the Internet Archive's copy saved 1 May 2024.",
      filePath: "/d/Page.html",
    });
  });
  it("fails a page with its titles", () => {
    expect(describeJobOutcome(website(), err({ name: "Error", message: "HTTP 404" }))).toEqual({
      status: "failed",
      title: "Download Failed",
      message: errorSummary("HTTP 404"),
    });
  });

  it("names a saved thumbnail", () => {
    expect(describeJobOutcome(thumbnail(), ok({ filePath: "/d/Clip.jpg" }))).toEqual({
      status: "done",
      title: "Thumbnail Saved",
      message: "Clip.jpg",
      filePath: "/d/Clip.jpg",
    });
  });
  it("saves a thumbnail without a known file", () => {
    expect(describeJobOutcome(thumbnail(), ok({ filePath: "" }))).toEqual({ status: "done", title: "Thumbnail Saved" });
  });
  it("fails a thumbnail", () => {
    expect(describeJobOutcome(thumbnail(), err({ name: "Error", message: "ERROR: no thumbnail" }))).toEqual({
      status: "failed",
      title: "Download Failed",
      message: errorSummary("ERROR: no thumbnail"),
    });
  });

  it("names a saved transcript", () => {
    expect(describeJobOutcome(transcript(), ok({ filePath: "/d/Clip.md", title: "Clip" }))).toEqual({
      status: "done",
      title: "Transcript Saved",
      message: "Clip.md",
      filePath: "/d/Clip.md",
    });
  });
  it.each(["none", "language"] as const)("says a transcript is unavailable (%s)", (reason) => {
    expect(
      describeJobOutcome(
        transcript(),
        err({ name: "NoTranscriptError", message: "This video has no captions.", reason }),
      ),
    ).toEqual({ status: "failed", title: "Transcript Unavailable", message: "This video has no captions." });
  });
  it("fails a transcript whose captions could not be fetched", () => {
    expect(
      describeJobOutcome(transcript(), err({ name: "NoTranscriptError", message: "HTTP Error 429", reason: "failed" })),
    ).toEqual({ status: "failed", title: "Download Failed", message: errorSummary("HTTP Error 429") });
  });
  it("fails a transcript on any other error", () => {
    expect(describeJobOutcome(transcript(), err({ name: "Error", message: "boom" }))).toEqual({
      status: "failed",
      title: "Download Failed",
      message: errorSummary("boom"),
    });
  });

  it("never sets a list for the other kinds", () => {
    for (const s of nonVideo) expect(describeJobOutcome(s, ok({ files: 2, filePath: "/d/a" })).list).toBeUndefined();
  });

  it("words a video job as before", () => {
    const video = spec("video", {
      binaryPath: "yt-dlp",
      options: { url: "https://e.com/x", format: "best", outputTemplate: "/d/%(title)s", ffmpegPath: "ffmpeg" },
      list: true,
      noun: "video",
      verb: "Download",
    });
    const files = ["/d/L/1.mp4", "/d/L/2.mp4"];
    const result: Result = { savedCount: 2, outcome: { ok: true, value: { filePath: files[1], files, total: 2 } } };
    const notice = { title: "Slow Down", message: "Wait a bit." };
    const expected = describeVideoOutcome({
      ...result,
      list: true,
      noun: "video",
      verb: "Download",
      folder: "/d",
      notice,
    });
    expect(describeJobOutcome(video, result, notice)).toEqual(expected);
    expect(expected.list).toEqual({ items: 2, folder: "/d/L" });
    const failure = err({ name: "Error", message: "HTTP Error 429" });
    expect(describeJobOutcome(video, failure, notice)).toEqual(
      describeVideoOutcome({ ...failure, list: true, noun: "video", verb: "Download", folder: "/d", notice }),
    );
  });
  it("words a live recording's job by its length cap", () => {
    const recording = spec("video", {
      binaryPath: "yt-dlp",
      options: {
        url: "https://e.com/x",
        format: "best",
        outputTemplate: "/d/%(title)s",
        ffmpegPath: "ffmpeg",
        live: { maxSeconds: 2 * 3600 },
      },
      list: false,
      noun: "video",
      verb: "Download",
    });
    const result: Result = {
      savedCount: 1,
      outcome: {
        ok: true,
        value: {
          filePath: "/d/ISS.mp4",
          files: ["/d/ISS.mp4"],
          live: { endedBy: "cap", leftovers: [], seconds: 7200 },
        },
      },
    };
    expect(describeJobOutcome(recording, result)).toEqual({
      status: "done",
      title: "Recording Saved",
      message: "ISS.mp4 · 2:00:00 · Stopped at the 2-hour limit.",
      filePath: "/d/ISS.mp4",
    });
  });
});

describe("downloadsCounted, against YouTube's hourly limit", () => {
  const video = (live?: object) =>
    spec("video", {
      binaryPath: "yt-dlp",
      options: {
        url: "https://youtube.com/watch?v=x",
        format: "b",
        outputTemplate: "/d/%(title)s",
        ...(live ? { live } : {}),
      },
      list: false,
      noun: "video",
      verb: "Download",
    });
  const snapshot = (stage: string, live?: object) =>
    ({ kind: "video", url: "u", folder: "/d", status: "running", stage, live }) as unknown as JobResult["snapshot"];
  const result = (o: Partial<JobResult>): JobResult => ({
    schema: 1,
    runId: "run-1",
    finishedAt: 1,
    savedCount: 0,
    outcome: { ok: false, error: { name: "AbortError", message: "aborted" } },
    snapshot: snapshot("prepare"),
    ...o,
  });
  const aborted = { ok: false as const, error: { name: "AbortError" as const, message: "aborted" } };

  it("counts a recording that began as one, whatever ended it", () => {
    // Discard Recording.
    expect(
      downloadsCounted(
        video({}),
        result({ outcome: aborted, snapshot: snapshot("record", { phase: "recording", seconds: 30 }) }),
      ),
    ).toBe(1);
    // A conversion that failed, with the files kept.
    const kept = {
      ok: false as const,
      error: { name: "FinishError" as const, message: "x", kept: ["/d/ISS.mp4.part"] },
    };
    expect(
      downloadsCounted(video({}), result({ outcome: kept, snapshot: snapshot("process", { phase: "finishing" }) })),
    ).toBe(1);
    // Saved.
    expect(
      downloadsCounted(
        video({}),
        result({ savedCount: 1, outcome: { ok: true, value: { files: ["/d/a.mp4"], filePath: "/d/a.mp4" } } }),
      ),
    ).toBe(1);
  });

  it("counts none for a wait that ended before the stream started", () => {
    const wait = video({ wait: { min: 300, max: 3600 } });
    expect(
      downloadsCounted(
        wait,
        result({ outcome: aborted, snapshot: snapshot("wait", { phase: "waiting", wait: true }) }),
      ),
    ).toBe(0);
    const gaveUp = { ok: false as const, error: { name: "StreamNotStartedError" as const, message: "gave up" } };
    expect(
      downloadsCounted(wait, result({ outcome: gaveUp, snapshot: snapshot("wait", { phase: "waiting", wait: true }) })),
    ).toBe(0);
    // Cancelled before yt-dlp even said it waits.
    expect(
      downloadsCounted(
        wait,
        result({ outcome: aborted, snapshot: snapshot("prepare", { phase: "waiting", wait: true }) }),
      ),
    ).toBe(0);
  });

  it("counts a download by the files it saved, as before", () => {
    expect(downloadsCounted(video(), result({ savedCount: 3, snapshot: snapshot("video") }))).toBe(3);
    expect(downloadsCounted(video(), result({ savedCount: 0, outcome: aborted, snapshot: snapshot("video") }))).toBe(0);
  });
});
