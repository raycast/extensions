// tests/jobs-other-jobs.test.ts
import { describe, it, expect, afterEach } from "vitest";
import { getPreferenceValues } from "@raycast/api";
import type { DownloadInit } from "../src/lib/download-session";
import { galleryJob, galleryLoginHint, thumbnailJob, transcriptJob, websiteJob } from "../src/lib/jobs/other-jobs";

// The stub hands out one preferences object, so a test can set a preference on it.
const preferences = getPreferenceValues<Record<string, unknown>>();

afterEach(() => {
  delete preferences.notifyWhenFinished;
});

const url = "https://example.com/page";
/** A session's snapshot passed as the start: more than the six fields a job keeps. */
const snapshotInit = {
  kind: "gallery",
  url,
  folder: "/out",
  title: "Page",
  format: "Best",
  meta: { uploader: "Someone" },
  status: "running",
  percent: 40,
} as unknown as DownloadInit;
const six = { kind: "gallery", url, folder: "/out", title: "Page", format: "Best", meta: { uploader: "Someone" } };
const titles = { done: "Downloaded", failed: "Download Failed" };

const builders = {
  gallery: () =>
    galleryJob({
      init: snapshotInit,
      binaryPath: "/bin/gallery-dl",
      options: { url, destination: "/out" },
      titles,
      loginHint: galleryLoginHint(undefined),
    }),
  website: () => websiteJob({ init: snapshotInit, save: { mode: "markdown", localImages: true }, titles }),
  thumbnail: () =>
    thumbnailJob({
      init: snapshotInit,
      binaryPath: "/bin/yt-dlp",
      options: { url, outputTemplate: "/out/%(title)s.%(ext)s" },
    }),
  transcript: () =>
    transcriptJob({
      init: snapshotInit,
      language: "en",
      tools: { ytdlPath: "/bin/yt-dlp", ffmpegPath: "/bin/ffmpeg", denoPath: "/bin/deno", forceIpv4: false, idleMs: 1 },
      cookiesFromBrowser: "firefox",
    }),
};

describe("the other kinds' builders", () => {
  for (const [kind, build] of Object.entries(builders)) {
    it(`builds a ${kind} job from the six fields of its start`, () => {
      const job = build();
      expect(job.kind).toBe(kind);
      expect(job.init).toEqual(six);
      expect(JSON.parse(JSON.stringify(job))).toEqual(job);
    });
    it(`notifies for a ${kind} job unless the preference is off`, () => {
      expect(build().notify).toBe(true);
      preferences.notifyWhenFinished = false;
      expect(build().notify).toBe(false);
    });
  }
  it("takes a page's link and folder from its start", () => {
    const job = websiteJob({ init: snapshotInit, save: { mode: "markdown", localImages: false }, titles });
    expect(job).toMatchObject({ url, folder: "/out", save: { mode: "markdown", localImages: false } });
    expect(job.linked).toBeUndefined();
  });
  it("takes a transcript's link and folder from its start", () => {
    expect(builders.transcript()).toMatchObject({ url, folder: "/out", language: "en", cookiesFromBrowser: "firefox" });
  });
});

describe("galleryLoginHint", () => {
  it("names the browser set under Cookies from Browser", () => {
    expect(galleryLoginHint("Firefox")).toBe("Sign in to the site in Firefox, or change the browser in preferences.");
  });
  it("asks for a browser when none is set", () => {
    expect(galleryLoginHint(undefined)).toBe("Set Cookies from Browser in preferences to use your browser's session.");
  });
});
