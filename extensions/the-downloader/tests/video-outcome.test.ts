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
