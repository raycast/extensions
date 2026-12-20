// tests/ytdlp-config.test.ts
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  VideoDownloadArgs,
  buildPlaylistArgs,
  buildThumbnailArgs,
  buildVideoDownloadArgs,
  fetchPlaylist,
  fetchVideoInfo,
  runThumbnailDownload,
  runVideoDownload,
  ytDlpLead,
} from "../src/lib/ytdlp";
import { buildTranscriptArgs, fetchSubtitlesWith } from "../src/lib/transcript-core";
import { JobResult, VideoJobSpec, createJobDir, jobsRoot, readJson, writeJsonAtomic } from "../src/lib/jobs/files";
import { videoJob } from "../src/lib/jobs/video-job";
import { runJob } from "../src/worker/run-job";

const FAKE = path.resolve("tests/fixtures/fake-args-ytdlp.mjs");

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

/** Each run of the fake yt-dlp's arguments, in order. */
function recordRuns(): () => string[][] {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "td-args-")), "args.jsonl");
  process.env.FAKE_ARGS = file;
  return () =>
    fs.existsSync(file)
      ? fs
          .readFileSync(file, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as string[])
      : [];
}

const video: VideoDownloadArgs = {
  url: "https://vimeo.com/1",
  format: "bv*+ba/b#mp4",
  outputTemplate: "/out/%(title)s.%(ext)s",
  ffmpegPath: "/bin/ffmpeg",
};

/** `--ignore-config` first and once, or not at all; never after the link. */
function expectLead(args: string[], ignored: boolean) {
  expect(args.filter((a) => a === "--ignore-config")).toHaveLength(ignored ? 1 : 0);
  if (ignored) expect(args[0]).toBe("--ignore-config");
}

describe("ytDlpLead", () => {
  it("ignores the config file unless asked, before the encoding Windows needs", () => {
    expect(ytDlpLead(undefined, "darwin")).toEqual(["--ignore-config"]);
    expect(ytDlpLead(false, "win32")).toEqual(["--ignore-config", "--encoding", "utf-8"]);
    expect(ytDlpLead(true, "darwin")).toEqual([]);
    expect(ytDlpLead(true, "win32")).toEqual(["--encoding", "utf-8"]);
  });
});

describe("every builder starts with it", () => {
  it("downloads, recordings, playlist listings, thumbnails and transcripts", () => {
    const thumb = { url: "https://vimeo.com/1", outputTemplate: "/out/%(title)s.%(ext)s" };
    const transcript = {
      url: "https://vimeo.com/1",
      languages: ["en"],
      ffmpegPath: "/bin/ffmpeg",
      outputTemplate: "/tmp/%(id)s.%(ext)s",
    };
    for (const useConfig of [undefined, false, true]) {
      const ignored = useConfig !== true;
      expectLead(buildVideoDownloadArgs({ ...video, useConfig }), ignored);
      expectLead(buildVideoDownloadArgs({ ...video, useConfig, live: { maxSeconds: 60 } }), ignored);
      expectLead(buildPlaylistArgs({ url: "https://vimeo.com/showcase/1", useConfig }), ignored);
      expectLead(buildThumbnailArgs({ ...thumb, useConfig }), ignored);
      expectLead(buildTranscriptArgs({ ...transcript, useConfig }), ignored);
    }
    // The rest of a command is what it was: only the lead differs.
    expect(buildVideoDownloadArgs({ ...video, useConfig: true })).toEqual(buildVideoDownloadArgs(video).slice(1));
  });

  it("the runs themselves: link details, a playlist's listing, a thumbnail, a download, a transcript", async () => {
    const runs = recordRuns();
    process.env.FAKE_STDOUT = JSON.stringify({ id: "x", title: "T", formats: [] });
    await fetchVideoInfo(FAKE, "https://vimeo.com/1", false, undefined, { timeoutMs: 10_000 });
    await fetchVideoInfo(FAKE, "https://vimeo.com/1", false, undefined, { timeoutMs: 10_000, useConfig: true });
    await fetchPlaylist(FAKE, "https://vimeo.com/showcase/1", false, undefined, { timeoutMs: 10_000 });
    await runThumbnailDownload(FAKE, { url: "https://vimeo.com/1", outputTemplate: "/tmp/%(id)s.%(ext)s" });
    await runVideoDownload(FAKE, video, () => undefined);
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "td-subs-"));
    await fetchSubtitlesWith(
      { ytdlPath: FAKE, ffmpegPath: FAKE, denoPath: "", forceIpv4: false, idleMs: 10_000, scratchRoot: scratch },
      "https://vimeo.com/1",
      "en",
    ).catch(() => undefined);
    const all = runs();
    expect(all).toHaveLength(7);
    all.forEach((args, i) => expectLead(args, i !== 1));
  });
});

describe("the worker", () => {
  /** A video job's folder whose order has `options`, run by the worker's own code. */
  async function runOrder(options: VideoJobSpec["options"]) {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "td-out-"));
    const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "td-job-"))), "run-1");
    const spec: VideoJobSpec = {
      schema: 1,
      runId: "run-1",
      key: "k",
      createdAt: Date.now(),
      init: { kind: "video", url: options.url, folder },
      notify: false,
      kind: "video",
      binaryPath: FAKE,
      options: { ...options, outputTemplate: path.join(folder, "%(title)s.%(ext)s") },
      list: false,
      noun: "video",
      verb: "Download",
    };
    writeJsonAtomic(path.join(dir, "job.json"), spec);
    await runJob(dir, { notify: async () => undefined });
    return readJson<JobResult>(path.join(dir, "result.json"));
  }

  it("ignores the config for an order without the flag (an older version's), uses it when the order says", async () => {
    const runs = recordRuns();
    await runOrder(video);
    await runOrder({ ...video, useConfig: true });
    const [older, asked] = runs();
    expectLead(older, true);
    expectLead(asked, false);
  });

  it("the order a command writes carries the flag", () => {
    const job = videoJob({
      init: { kind: "video", url: video.url, folder: "/out" },
      binaryPath: FAKE,
      options: { ...video, useConfig: true, abortSignal: new AbortController().signal },
      list: false,
      noun: "video",
      verb: "Download",
      rateCheck: { allowed: true, session: "guest" } as never,
      count: 1,
    });
    expect(job.options.useConfig).toBe(true);
    expect("abortSignal" in job.options).toBe(false);
  });
});
