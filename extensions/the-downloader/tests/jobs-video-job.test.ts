// tests/jobs-video-job.test.ts
import { describe, it, expect } from "vitest";
import { videoJob } from "../src/lib/jobs/video-job";

const base = {
  init: { kind: "video" as const, url: "https://www.youtube.com/watch?v=abc", folder: "/out" },
  binaryPath: "/bin/yt-dlp",
  options: {
    url: "https://www.youtube.com/watch?v=abc",
    format: "best#mp4",
    outputTemplate: "/out/%(title)s.%(ext)s",
    ffmpegPath: "/bin/ffmpeg",
    abortSignal: new AbortController().signal,
    onFileSaved: () => undefined,
  },
  list: false,
  noun: "video" as const,
  verb: "Download" as const,
  count: 1,
};

describe("videoJob", () => {
  it("carries the reservation and the session, and drops what can't be written to a file", () => {
    const job = videoJob({
      ...base,
      rateCheck: { allowed: true, session: "premium", reservationId: "res-1" } as never,
      cookiesFromBrowser: "firefox",
    });
    expect(job.reservation).toEqual({ id: "res-1", bucket: "account", count: 1 });
    expect(job.youtube).toEqual({ cookiesFromBrowser: "firefox", session: "premium" });
    expect(job.options).not.toHaveProperty("abortSignal");
    expect(job.options).not.toHaveProperty("onFileSaved");
    expect(JSON.parse(JSON.stringify(job))).toEqual(job);
  });
  it("keeps a recording's options and drops its finish signal", () => {
    const job = videoJob({
      ...base,
      options: { ...base.options, live: { maxSeconds: 3600 }, finishSignal: new AbortController().signal },
      rateCheck: { allowed: true, session: "guest" } as never,
    });
    expect(job.options.live).toEqual({ maxSeconds: 3600 });
    expect(job.options).not.toHaveProperty("finishSignal");
    expect(JSON.parse(JSON.stringify(job))).toEqual(job);
  });
  it("reserves what the hour had left for a list", () => {
    const job = videoJob({
      ...base,
      list: true,
      count: 20,
      rateCheck: { allowed: true, session: "guest", reservationId: "res-2", granted: 7 } as never,
    });
    expect(job.reservation).toEqual({ id: "res-2", bucket: "guest", count: 7 });
  });
  it("has no reservation and no YouTube part for another site", () => {
    const job = videoJob({
      ...base,
      init: { ...base.init, url: "https://vimeo.com/1" },
      options: { ...base.options, url: "https://vimeo.com/1" },
      rateCheck: { allowed: true, session: "guest" } as never,
    });
    expect(job.reservation).toBeUndefined();
    expect(job.youtube).toBeUndefined();
  });
});
