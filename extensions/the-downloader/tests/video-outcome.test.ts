import { describe, it, expect } from "vitest";
import { describeVideoOutcome } from "../src/lib/video-outcome";

const base = { savedCount: 0, list: false, noun: "video" as const, verb: "Download" as const, folder: "/out" };
const ok = (value: object) => ({ ok: true as const, value: { filePath: "", files: [], ...value } });
const err = (name: string, message: string) => ({ ok: false as const, error: { name, message } as never });

describe("describeVideoOutcome", () => {
  it("names the file of a single download", () => {
    expect(
      describeVideoOutcome({
        ...base,
        outcome: ok({ filePath: "/out/Clip (a).mp4", files: ["/out/Clip (a).mp4"] }),
        savedCount: 1,
      }),
    ).toEqual({ status: "done", title: "Downloaded", message: "Clip (a).mp4", filePath: "/out/Clip (a).mp4" });
  });
  it("sums up a playlist and names its folder", () => {
    const files = ["/out/List/1.mp4", "/out/List/2.mp4"];
    expect(
      describeVideoOutcome({
        ...base,
        list: true,
        outcome: ok({ filePath: files[1], files, total: 2 }),
        savedCount: 2,
      }),
    ).toEqual({
      status: "done",
      title: "Playlist Downloaded",
      message: "2 videos",
      list: { items: 2, folder: "/out/List" },
    });
  });
  it("fails a playlist the site stopped", () => {
    const out = describeVideoOutcome({
      ...base,
      list: true,
      outcome: ok({ files: ["/out/L/1.mp4"], total: 5, failure: "ERROR: HTTP Error 429", blocked: true }),
      savedCount: 1,
    });
    expect(out.status).toBe("failed");
    expect(out.title).toBe("Site Stopped the Download");
  });
  it("says what a stopped playlist kept", () => {
    expect(
      describeVideoOutcome({ ...base, list: true, verb: "Run", outcome: err("AbortError", "aborted"), savedCount: 3 }),
    ).toEqual({
      status: "cancelled",
      title: "Cancelled",
      message: "3 videos saved. Run it again for the rest: saved ones are skipped.",
    });
  });
  it("leaves a stopped single download without a message", () => {
    expect(describeVideoOutcome({ ...base, outcome: err("AbortError", "aborted") })).toEqual({
      status: "cancelled",
      title: "Cancelled",
    });
  });
  it("explains a live stream", () => {
    expect(
      describeVideoOutcome({ ...base, outcome: err("LiveStreamError", "Live streams are not supported") }),
    ).toEqual({
      status: "failed",
      title: "Live streams are not supported",
      message: "Try again once the stream has ended.",
    });
  });
  it("uses the cooldown notice for a rate limit", () => {
    expect(
      describeVideoOutcome({
        ...base,
        outcome: err("Error", "ERROR: Sign in to confirm you’re not a bot"),
        notice: { title: "YouTube Rate Limit", message: "Try again in 30 minutes." },
      }),
    ).toEqual({ status: "failed", title: "YouTube Rate Limit", message: "Try again in 30 minutes." });
  });
  it("shows the tool's last error line for a plain failure", () => {
    const out = describeVideoOutcome({
      ...base,
      outcome: err("Error", "WARNING: slow\nERROR: unable to download video data: HTTP Error 500"),
    });
    expect(out).toEqual({
      status: "failed",
      title: "Download Failed",
      message: "ERROR: unable to download video data: HTTP Error 500",
    });
  });
  it("names an interrupted download", () => {
    expect(
      describeVideoOutcome({
        ...base,
        outcome: err("InterruptedError", "The download stopped before it finished. Start it again."),
      }),
    ).toEqual({
      status: "failed",
      title: "Download Interrupted",
      message: "The download stopped before it finished. Start it again.",
    });
  });
});

describe("describeVideoOutcome, a live recording", () => {
  const live = { ...base, live: { maxSeconds: 4 * 3600 } };
  const file = "/out/ISS (abc) 2026-12-20 05.02.07.mp4";
  const saved = (endedBy: string, extra: object = {}) =>
    describeVideoOutcome({
      ...live,
      savedCount: 1,
      outcome: ok({ filePath: file, files: [file], live: { endedBy, leftovers: [], seconds: 3723.4 }, ...extra }),
    });
  const STATS = "frame= 100 fps= 15 q=-1.0 size=  512KiB time=00:00:40.03 bitrate= 104.8kbits/s speed=1.58x";

  it("names the file and its length after a plain stop", () => {
    expect(saved("finish")).toEqual({
      status: "done",
      title: "Recording Saved",
      message: "ISS (abc) 2026-12-20 05.02.07.mp4 · 1:02:03",
      filePath: file,
    });
  });
  it("says why it ended when it was not a plain stop", () => {
    const message = (endedBy: string, extra?: object) => saved(endedBy, extra).message;
    expect(message("ended")).toBe("ISS (abc) 2026-12-20 05.02.07.mp4 · 1:02:03 · The stream ended.");
    expect(message("cap")).toContain("· Stopped at the 4-hour limit.");
    expect(message("disk")).toContain("· Stopped: the disk is almost full.");
    expect(message("idle")).toContain("· The stream stopped responding; what was recorded is saved.");
    expect(message("interrupted")).toContain("· The recording was interrupted; what was recorded is saved.");
    expect(message("stopped")).toContain("· The recording was interrupted; what was recorded is saved.");
  });
  it("words the limit it stopped at in minutes when it is not whole hours", () => {
    expect(
      describeVideoOutcome({
        ...base,
        live: { maxSeconds: 60 },
        outcome: ok({ filePath: file, files: [file], live: { endedBy: "cap", leftovers: [] } }),
      }).message,
    ).toBe("ISS (abc) 2026-12-20 05.02.07.mp4 · Stopped at the 1-minute limit.");
  });
  it("picks the error out of ffmpeg's statistics and never shows them", () => {
    const out = saved("error", { failure: `${STATS}\n${STATS}\nERROR: unable to download: HTTP Error 404\n${STATS}` });
    expect(out.status).toBe("done");
    expect(out.message).toContain("HTTP Error 404");
    expect(out.message).not.toContain("frame=");
    expect(saved("error", { failure: `${STATS}\n${STATS}` }).message).not.toContain("frame=");
  });
  it("fails as a recording, without ffmpeg's statistics", () => {
    const out = describeVideoOutcome({
      ...live,
      outcome: err("Error", `${STATS}\nERROR: [youtube] abc: This live event has ended.`),
    });
    expect(out).toEqual({
      status: "failed",
      title: "Recording Failed",
      message: "ERROR: [youtube] abc: This live event has ended.",
    });
    expect(describeVideoOutcome({ ...live, outcome: err("Error", STATS) }).message).not.toContain("frame=");
  });
  it("says where a recording it could not convert is", () => {
    for (const name of ["FinishError", "InterruptedError"]) {
      const kept = ["/out/ISS (abc).f394.mp4.part", "/out/ISS (abc).f140.mp4.part"];
      expect(
        describeVideoOutcome({
          ...live,
          outcome: { ok: false, error: { name, message: "The recording couldn't be finished.", kept } as never },
        }),
      ).toEqual({
        status: "failed",
        title: "Recording Kept",
        message:
          "The recording could not be converted. It is in /out: ISS (abc).f394.mp4.part, ISS (abc).f140.mp4.part.",
      });
    }
  });
  it("names a stream that never started, a discard, and one that died while waiting", () => {
    expect(
      describeVideoOutcome({
        ...live,
        outcome: err("StreamNotStartedError", "The stream didn't start within 24 hours."),
      }),
    ).toEqual({
      status: "failed",
      title: "The Stream Didn't Start",
      message: "The stream didn't start within 24 hours.",
    });
    expect(describeVideoOutcome({ ...live, outcome: err("AbortError", "aborted") })).toEqual({
      status: "cancelled",
      title: "Cancelled",
    });
    expect(
      describeVideoOutcome({
        ...live,
        outcome: err("InterruptedError", "The download stopped before it finished. Start it again."),
      }).title,
    ).toBe("Download Interrupted");
  });
});
