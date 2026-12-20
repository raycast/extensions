// tests/batch.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getPreferenceValues } from "@raycast/api";
import {
  CHANNEL_REFUSAL,
  PLAYLIST_REFUSAL,
  batchCapText,
  classify,
  extractLinks,
  linkKey,
  planBatch,
} from "../src/lib/batch";
import { SPOTIFY_REFUSAL } from "../src/lib/detect";
import {
  BatchSettings,
  BatchTooLargeError,
  LEFT_OUT,
  batchJob,
  batchSummary,
  batchTag,
  foldersFor,
  freshToolsFor,
  queueBatch,
  toolsNeeded,
} from "../src/lib/jobs/batch-jobs";
import {
  BATCH_OPEN_STALE_MS,
  batchFinishedText,
  batchesNotYetTold,
  closeBatch,
  notifyBatchIfDone,
  openBatch,
} from "../src/lib/jobs/batch-notify";
import {
  AlreadyRunningError,
  NewJob,
  PausedJobError,
  pauseJob,
  pauseQueuedForSite,
  stopJob,
  watchJob,
} from "../src/lib/jobs/client";
import {
  PAUSED_TOOL_TEXT,
  pauseEverything,
  pausedToastText,
  pausedToolText,
  resumeInTurn,
} from "../src/lib/jobs/queue-view";
import { settleFinishedJobs } from "../src/lib/jobs/settle";
import {
  JobResult,
  JobSpec,
  PAUSED_FILE,
  QUEUED_FILE,
  STARTED_FILE,
  VideoJobSpec,
  createJobDir,
  touch,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { batchMaxLinks, limitLines } from "../src/lib/limits";
import type { RateLimitCheck } from "../src/lib/rate-limit";
import { composeVideoFormat } from "../src/lib/video-format";
import { DEFAULT_FILE_NAME, FileName, fileNameOrDefault } from "../src/lib/file-name";
import { describeVideoOutcome } from "../src/lib/video-outcome";
import { buildVideoDownloadArgs, runVideoDownload } from "../src/lib/ytdlp";
import { runJob } from "../src/worker/run-job";

const preferences = getPreferenceValues<Record<string, unknown>>();

describe("extractLinks", () => {
  it("finds links in prose without the punctuation around them", () => {
    const text =
      "See https://example.com/a. Also (https://example.com/b), and “https://example.com/c”! Then 'https://example.com/d'?";
    expect(extractLinks(text)).toEqual([
      "https://example.com/a",
      "https://example.com/b",
      "https://example.com/c",
      "https://example.com/d",
    ]);
  });
  it("reads Markdown links and links in angle brackets", () => {
    const text = "[a video](https://www.youtube.com/watch?v=abc) and <https://example.com/x> and [https://e.com/y](https://e.com/y)";
    expect(extractLinks(text)).toEqual([
      "https://www.youtube.com/watch?v=abc",
      "https://example.com/x",
      "https://e.com/y",
    ]);
  });
  it("keeps the brackets a link opens itself", () => {
    expect(extractLinks("[Foo](https://en.wikipedia.org/wiki/Foo_(bar)).")).toEqual([
      "https://en.wikipedia.org/wiki/Foo_(bar)",
    ]);
    expect(extractLinks("https://en.wikipedia.org/wiki/Foo_(bar)")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
    expect(extractLinks("[https://example.com/list]")).toEqual(["https://example.com/list"]);
  });
  it("takes one per line, in order, each once", () => {
    const text = [
      "https://example.com/one",
      "https://EXAMPLE.com/one#comments",
      "https://example.com/two/",
      "https://example.com/two",
      "",
      "https://example.com/one",
    ].join("\n");
    expect(extractLinks(text)).toEqual(["https://example.com/one", "https://example.com/two/", "https://example.com/two"]);
  });
  it("takes only whole http(s) links", () => {
    expect(extractLinks("ftp://example.com/a example.com/b javascript:alert(1) https:// http://x")).toEqual([]);
    expect(extractLinks("https://exa\\mple.com/a")).toEqual([]);
  });
  it("keys a link by its parsed address", () => {
    expect(linkKey("https://Example.com")).toBe(linkKey("https://example.com/#top"));
  });
});

describe("classify", () => {
  it("refuses Spotify, YouTube playlists and channels with a reason", () => {
    expect(classify("https://open.spotify.com/track/1").refusal).toBe(SPOTIFY_REFUSAL.title);
    expect(classify("https://www.youtube.com/playlist?list=PL1").refusal).toBe(PLAYLIST_REFUSAL);
    expect(classify("https://www.youtube.com/@nasa").refusal).toBe(CHANNEL_REFUSAL);
    expect(classify("https://www.youtube.com/@nasa/videos").refusal).toBe(CHANNEL_REFUSAL);
  });
  it("takes a video in a list as the video", () => {
    expect(classify("https://www.youtube.com/watch?v=abc&list=PL1")).toEqual({
      url: "https://www.youtube.com/watch?v=abc&list=PL1",
      site: "youtube.com",
      type: "video",
    });
  });
  it("says what each link is and its site", () => {
    expect(classify("https://youtu.be/abc")).toMatchObject({ site: "youtube.com", type: "video" });
    expect(classify("https://www.reddit.com/r/pics/comments/1")).toMatchObject({ site: "reddit.com", type: "gallery" });
    expect(classify("https://news.bbc.co.uk/story")).toMatchObject({ site: "bbc.co.uk", type: "webpage" });
    expect(classify("https://news.bbc.co.uk/story").refusal).toBeUndefined();
  });
});

describe("planBatch", () => {
  const links = ["a", "b", "c", "d"].map((url) => ({ url }));
  it("takes the first ones up to the cap and leaves refused ones out", () => {
    const refused = { url: "r", refusal: "no" };
    const plan = planBatch([links[0], refused, links[1], links[2]], 2);
    expect(plan.taken).toEqual([links[0], links[1]]);
    expect(plan.over).toEqual([links[2]]);
    expect(plan.refused).toEqual([refused]);
  });
  it("takes all without a cap", () => {
    expect(planBatch(links, undefined).taken).toEqual(links);
  });
  it("words the cap", () => {
    expect(batchCapText(20)).toBe("Up to 20 links at once (Limits: Links per Batch).");
  });
});

describe("Limits: Links per Batch", () => {
  beforeEach(() => {
    delete preferences.limitBatchLinks;
    delete preferences.disableDownloadLimits;
  });
  it("defaults to 20, 0 is no cap, and Disable Download Limits lifts it", () => {
    expect(batchMaxLinks()).toBe(20);
    preferences.limitBatchLinks = "5";
    expect(batchMaxLinks()).toBe(5);
    preferences.limitBatchLinks = "0";
    expect(batchMaxLinks()).toBeUndefined();
    preferences.limitBatchLinks = "5";
    preferences.disableDownloadLimits = true;
    expect(batchMaxLinks()).toBeUndefined();
  });
  it("is listed with the other limits", () => {
    expect(limitLines().find((line) => line.name === "limitBatchLinks")).toEqual({
      name: "limitBatchLinks",
      label: "Links per Batch",
      value: "20",
    });
  });
});

function settings(patch: Partial<BatchSettings> = {}): BatchSettings {
  return {
    folder: "/out",
    markdownFolder: "/notes",
    config: {
      videoMediaType: "video",
      videoQuality: "1080",
      videoContainer: "mp4",
      audioFormat: "mp3",
      webpageSaveMode: "complete",
    },
    webpage: { markdownImages: false, linkedFiles: false },
    tools: {
      ytdlp: "/bin/yt-dlp",
      ffmpeg: "/bin/ffmpeg",
      ffprobe: "/bin/ffprobe",
      deno: "/bin/deno",
      galleryDl: "/bin/gallery-dl",
      monolith: "/bin/monolith",
    },
    idleMs: 120_000,
    extrasOf: () => ({ embedMetadata: false, sponsorCut: [], forceIpv4: false }) as never,
    galleryBrowser: { spec: "firefox", label: "Firefox" },
    limits: true,
    sleep: { requests: 1, interval: 2, maxInterval: 5 },
    gallery: { maxFiles: 60, sleep: "1-3", sleepRequest: 1 },
    archiveFor: (url, kind) => `/archives/${kind}-${encodeURIComponent(url)}.txt`,
    notify: true,
    ...patch,
  };
}
const allowed = (reservationId?: string) =>
  ({ allowed: true, session: "guest", reservationId, granted: reservationId ? 1 : undefined }) as RateLimitCheck;
const tagFor = (s: BatchSettings, site: string) => batchTag({ id: "b-1", size: 3, site, settings: s });

describe("batchJob", () => {
  it("builds a YouTube video as one video, with the pauses and the batch tag, and no notification of its own", () => {
    const s = settings();
    const link = classify("https://www.youtube.com/watch?v=abc&list=PL1");
    const job = batchJob({ link, settings: s, media: "prefs", rateCheck: allowed("res-1"), tag: tagFor(s, link.site) });
    expect(job.kind).toBe("video");
    const video = job as Extract<NewJob, { kind: "video" }>;
    expect(video.list).toBe(false);
    expect(video.options.playlist).toEqual({ maxItems: 1 });
    expect(video.options.downloadArchive).toBeUndefined();
    expect(video.options.sleep).toEqual({ requests: 1, interval: 2, maxInterval: 5 });
    expect(video.options.format).toBe(
      composeVideoFormat({ mediaType: "video", quality: "1080", container: "mp4", audioFormat: "mp3" }),
    );
    expect(video.init).toEqual({ kind: "video", url: link.url, folder: "/out", format: "1080p · MP4" });
    expect(video.reservation).toEqual({ id: "res-1", bucket: "guest", count: 1 });
    expect(video.notify).toBe(false);
    expect(video.batch).toEqual({ id: "b-1", size: 3, site: "youtube.com", oneAtATime: true, notify: true });
    // `--no-playlist` keeps a video in a list to its video; the first item only, should the link be a list anyway.
    const args = buildVideoDownloadArgs({ ...video.options });
    expect(args).toContain("--no-playlist");
    expect(args.join(" ")).toContain("--playlist-items 1-1");
    expect(args).not.toContain("--max-downloads");
    expect(args.join(" ")).toContain("--sleep-interval 2");
  });
  it("gives a video link on another site its archive, so a list stops after one video and says there are more", () => {
    const s = settings();
    const link = classify("https://vimeo.com/showcase/1");
    const video = batchJob({ link, settings: s, media: "prefs", rateCheck: allowed(), tag: tagFor(s, link.site) }) as Extract<
      NewJob,
      { kind: "video" }
    >;
    expect(video.options.downloadArchive).toBe(`/archives/video-${encodeURIComponent(link.url)}.txt`);
    expect(video.reservation).toBeUndefined();
    const args = buildVideoDownloadArgs({ ...video.options });
    expect(args.join(" ")).toContain("--max-downloads 1");
    expect(args).not.toContain("--playlist-items");
  });
  it("marks a video named by a template of the person's, so its cover is fetched in a folder of its own", () => {
    const link = classify("https://www.youtube.com/watch?v=abc");
    const named = (fileName?: FileName) => {
      const s = settings({ extrasOf: () => ({ embedMetadata: true, sponsorCut: [], forceIpv4: false, fileName }) as never });
      return batchJob({ link, settings: s, media: "prefs", rateCheck: allowed(), tag: tagFor(s, link.site) }) as Extract<
        NewJob,
        { kind: "video" }
      >;
    };
    const custom = fileNameOrDefault("{title}");
    expect(named(custom).options.customName).toBe(true);
    expect(buildVideoDownloadArgs({ ...named(custom).options })).toContain("pl_thumbnail:");
    expect(named(DEFAULT_FILE_NAME).options.customName).toBe(false);
    expect(named(undefined).options.customName).toBe(false);
  });
  it("takes the media choice for video links only", () => {
    const s = settings();
    const video = classify("https://www.youtube.com/watch?v=abc");
    const audio = batchJob({ link: video, settings: s, media: "audio", rateCheck: allowed(), tag: tagFor(s, "youtube.com") }) as Extract<
      NewJob,
      { kind: "video" }
    >;
    expect(audio.options.format).toBe("bestaudio#mp3");
    expect(audio.init).toMatchObject({ kind: "audio", format: "MP3" });
    expect(audio.noun).toBe("file");
    const asPrefs = batchJob({
      link: video,
      settings: settings({ config: { ...s.config, videoMediaType: "audio" } }),
      media: "video",
      rateCheck: allowed(),
      tag: tagFor(s, "youtube.com"),
    });
    expect(asPrefs.init.kind).toBe("video");
    const gallery = batchJob({
      link: classify("https://www.reddit.com/r/pics/comments/1"),
      settings: s,
      media: "audio",
      rateCheck: allowed(),
      tag: tagFor(s, "reddit.com"),
    });
    expect(gallery.kind).toBe("gallery");
  });
  it("has no pauses and no one-at-a-time rule with the limits off", () => {
    const s = settings({ limits: false, sleep: undefined, gallery: {} });
    const link = classify("https://www.youtube.com/watch?v=abc");
    const video = batchJob({ link, settings: s, media: "prefs", rateCheck: allowed(), tag: tagFor(s, link.site) }) as Extract<
      NewJob,
      { kind: "video" }
    >;
    expect(video.options.sleep).toBeUndefined();
    expect(video.options.playlist).toEqual({ maxItems: 1 });
    expect(video.batch?.oneAtATime).toBe(false);
    expect(buildVideoDownloadArgs({ ...video.options }).join(" ")).not.toContain("--sleep");
  });
  it("builds a gallery and a webpage as Fast Download does", () => {
    const s = settings({ config: { ...settings().config, webpageSaveMode: "markdown" } });
    const gallery = batchJob({
      link: classify("https://www.reddit.com/r/pics/comments/1"),
      settings: s,
      media: "prefs",
      rateCheck: allowed(),
      tag: tagFor(s, "reddit.com"),
    }) as Extract<NewJob, { kind: "gallery" }>;
    expect(gallery.options).toMatchObject({ destination: "/out", cookiesFromBrowser: "firefox", maxFiles: 60, sleep: "1-3" });
    expect(gallery.notify).toBe(false);
    const page = batchJob({
      link: classify("https://example.com/post"),
      settings: s,
      media: "prefs",
      rateCheck: allowed(),
      tag: tagFor(s, "example.com"),
    }) as Extract<NewJob, { kind: "website" }>;
    expect(page.folder).toBe("/notes");
    expect(page.save).toEqual({ mode: "markdown", localImages: false });
    expect(page.batch?.site).toBe("example.com");
    expect(foldersFor([classify("https://example.com/post"), classify("https://youtu.be/a")], s)).toEqual([
      { folder: "/notes", allowNew: true },
      { folder: "/out", allowNew: false },
    ]);
  });
  it("needs the tools of the kinds picked, Deno only for YouTube, monolith only for HTML", () => {
    const s = settings({ tools: { ...settings().tools, deno: undefined } });
    const names = (urls: string[], o = s) => toolsNeeded(urls.map(classify), o).map((t) => t.name);
    expect(names(["https://vimeo.com/1"])).toEqual(["yt-dlp", "ffmpeg", "ffprobe"]);
    expect(names(["https://youtu.be/a"])).toEqual(["yt-dlp", "ffmpeg", "ffprobe", "Deno"]);
    expect(toolsNeeded([classify("https://youtu.be/a")], s).find((t) => t.name === "Deno")?.path).toBe("");
    expect(names(["https://example.com/a"])).toEqual(["monolith"]);
    expect(names(["https://example.com/a"], settings({ config: { ...s.config, webpageSaveMode: "markdown" } }))).toEqual([]);
    expect(freshToolsFor([classify("https://vimeo.com/1"), classify("https://www.reddit.com/r/a/comments/1")], s)).toEqual([
      "yt-dlp",
      "ffmpeg",
      "ffprobe",
      "gallery-dl",
      "deno",
    ]);
  });
});

describe("queueBatch", () => {
  const refused = (reason: "cooldown" | "budget") =>
    ({
      allowed: false,
      reason,
      session: "guest",
      waitMinutes: 10,
      title: reason === "cooldown" ? "YouTube Cooldown Active" : "YouTube Safety Limit Reached",
      message: reason === "cooldown" ? "Try again in 10 minutes." : "Reached the hourly limit.",
      used: 30,
    }) as RateLimitCheck;
  function harness(o: {
    reserve?: (url: string, n: number) => RateLimitCheck;
    start?: (job: NewJob) => void;
  }) {
    const calls = { reserved: [] as string[], started: [] as string[], givenBack: [] as (string | undefined)[], letGo: [] as (string | undefined)[] };
    let n = 0;
    const effects = {
      build: (link: { url: string }, rateCheck: RateLimitCheck) =>
        ({ kind: "website", init: { kind: "website", url: link.url, folder: "/out" }, rateCheck }) as unknown as NewJob,
      reserve: async (link: { url: string }) => {
        calls.reserved.push(link.url);
        return o.reserve ? o.reserve(link.url, ++n) : allowed(`res-${++n}`);
      },
      start: async (job: NewJob) => {
        o.start?.(job);
        calls.started.push(job.init.url);
        return { runId: "r", dir: "/d" };
      },
      giveBack: async (id: string | undefined) => {
        calls.givenBack.push(id);
      },
      letGo: (id: string | undefined) => {
        calls.letGo.push(id);
      },
    };
    return { calls, effects };
  }
  const yt = (id: string) => classify(`https://www.youtube.com/watch?v=${id}`);

  it("stops asking after a cooldown and leaves every later YouTube video out", async () => {
    const { calls, effects } = harness({
      // As reserveYouTubeDownload answers: another site is never refused.
      reserve: (url, n) => (n === 1 ? allowed("res-1") : url.includes("youtube") ? refused("cooldown") : allowed()),
    });
    const report = await queueBatch([yt("a"), yt("b"), classify("https://example.com/p"), yt("c"), classify("https://vimeo.com/1")], effects);
    expect(calls.reserved).toEqual(["https://www.youtube.com/watch?v=a", "https://www.youtube.com/watch?v=b", "https://vimeo.com/1"]);
    expect(calls.started).toEqual(["https://www.youtube.com/watch?v=a", "https://example.com/p", "https://vimeo.com/1"]);
    expect(report.queued).toBe(3);
    expect(report.leftOut.map((l) => l.reason)).toEqual([LEFT_OUT.cooldown, LEFT_OUT.cooldown]);
    expect(calls.letGo).toContain("res-1");
    expect(batchSummary(report)).toEqual({ title: "3 queued", message: "2 left out: YouTube cooldown" });
  });
  it("asks again for each video after the hour's budget refused one", async () => {
    const { calls, effects } = harness({ reserve: (_url, n) => (n === 2 ? refused("budget") : allowed(`res-${n}`)) });
    const report = await queueBatch([yt("a"), yt("b"), yt("c")], effects);
    expect(calls.reserved).toHaveLength(3);
    expect(report.queued).toBe(2);
    expect(batchSummary(report)).toEqual({ title: "2 queued", message: "1 left out: hourly YouTube limit" });
  });
  it("counts a download that runs, waits or is paused already, and gives its reservation back", async () => {
    const states = { b: "running", c: "queued", d: "paused" } as const;
    const { calls, effects } = harness({
      reserve: (url) => allowed(`res-${url.slice(-1)}`),
      start: (job) => {
        const state = states[job.init.url.slice(-1) as keyof typeof states];
        if (state) throw new AlreadyRunningError("x", "/x", state);
      },
    });
    const report = await queueBatch([yt("a"), yt("b"), yt("c"), yt("d")], effects);
    expect(report.queued).toBe(1);
    expect(report.already).toEqual({ running: 1, queued: 1, paused: 1 });
    expect(calls.givenBack).toEqual(["res-b", "res-c", "res-d"]);
    expect(calls.letGo).toEqual(["res-a"]);
    expect(batchSummary(report)).toEqual({
      title: "1 queued",
      message: "1 already downloading · 1 already in the queue · 1 already paused",
    });
  });
  it("leaves a link out when its job cannot start, with the hour given back", async () => {
    const { calls, effects } = harness({
      start: (job) => {
        if (job.init.url.endsWith("b")) throw new Error("The download could not be started.");
      },
    });
    const report = await queueBatch([yt("a"), yt("b")], effects);
    expect(report.queued).toBe(1);
    expect(report.leftOut).toEqual([
      { url: "https://www.youtube.com/watch?v=b", reason: LEFT_OUT.failed, error: "The download could not be started." },
    ]);
    expect(calls.givenBack).toEqual(["res-2"]);
  });
  it("says why when nothing was queued", async () => {
    const { effects } = harness({ reserve: () => refused("budget") });
    const report = await queueBatch([yt("a"), yt("b")], effects);
    expect(batchSummary(report)).toEqual({
      title: "Nothing Queued",
      message: "2 left out: hourly YouTube limit · Reached the hourly limit.",
    });
  });
  it("reserves nothing for a gallery or a webpage", async () => {
    const { calls, effects } = harness({});
    await queueBatch([classify("https://example.com/p"), classify("https://www.reddit.com/r/a/comments/1")], effects);
    expect(calls.reserved).toEqual([]);
    expect(calls.started).toHaveLength(2);
  });
});

// The batch notification, from job folders as the worker leaves them.
function batchRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "batch-"));
}
function batchSpec(runId: string, url: string, patch: Partial<VideoJobSpec> = {}, batch: Partial<NonNullable<JobSpec["batch"]>> = {}): VideoJobSpec {
  return {
    schema: 1,
    runId,
    key: runId,
    kind: "video",
    createdAt: Date.now(),
    init: { kind: "video", url, folder: "/out" },
    binaryPath: "/bin/yt-dlp",
    options: { url, format: "best#mp4", outputTemplate: "/out/%(title)s.%(ext)s", ffmpegPath: "ffmpeg" },
    list: false,
    noun: "video",
    verb: "Run",
    notify: false,
    batch: { id: "b-1", size: 3, site: "example.com", oneAtATime: true, notify: true, ...batch },
    ...patch,
  };
}
function addJob(root: string, runId: string, end: "done" | "failed" | "cancelled" | "queued" | "paused", batch = {}) {
  const dir = createJobDir(root, runId);
  writeJsonAtomic(path.join(dir, "job.json"), batchSpec(runId, `https://example.com/${runId}`, {}, batch));
  if (end === "queued") writeJsonAtomic(path.join(dir, QUEUED_FILE), { schema: 1, at: Date.now() });
  else if (end === "paused") writeJsonAtomic(path.join(dir, PAUSED_FILE), { schema: 1, at: Date.now(), reason: "user" });
  else {
    const outcome: JobResult["outcome"] =
      end === "done"
        ? { ok: true, value: { filePath: `/out/${runId}.mp4`, files: [`/out/${runId}.mp4`] } }
        : { ok: false, error: { name: end === "failed" ? "Error" : "AbortError", message: "ERROR: nope" } };
    writeJsonAtomic(path.join(dir, "result.json"), {
      schema: 1,
      runId,
      finishedAt: Date.now(),
      savedCount: end === "done" ? 1 : 0,
      outcome,
      snapshot: {} as never,
    } satisfies JobResult);
  }
  return dir;
}

describe("batch notification", () => {
  const posted: string[][] = [];
  const notify = async (title: string, message: string) => {
    posted.push([title, message]);
  };
  beforeEach(() => {
    posted.length = 0;
  });

  it("posts one notification with the counts once every job has ended", async () => {
    const root = batchRoot();
    addJob(root, "a", "done");
    addJob(root, "b", "done");
    addJob(root, "c", "failed");
    addJob(root, "d", "cancelled");
    addJob(root, "x", "queued", { id: "other" });
    expect(await notifyBatchIfDone(root, "b-1", notify)).toBe(true);
    expect(posted).toEqual([["The Downloader", "Batch finished · 2 saved, 1 failed"]]);
  });
  it("posts none while a job of the batch waits or is paused", async () => {
    const root = batchRoot();
    addJob(root, "a", "done");
    addJob(root, "b", "queued");
    expect(await notifyBatchIfDone(root, "b-1", notify)).toBe(false);
    const paused = batchRoot();
    addJob(paused, "a", "done");
    addJob(paused, "b", "paused");
    expect(await notifyBatchIfDone(paused, "b-1", notify)).toBe(false);
    expect(posted).toEqual([]);
  });
  it("posts exactly one when two jobs end at the same moment", async () => {
    const root = batchRoot();
    addJob(root, "a", "done");
    addJob(root, "b", "done");
    const both = await Promise.all([notifyBatchIfDone(root, "b-1", notify), notifyBatchIfDone(root, "b-1", notify)]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await notifyBatchIfDone(root, "b-1", notify)).toBe(false);
    expect(posted).toHaveLength(1);
  });
  it("waits while the batch is still being queued, unless that was long ago", async () => {
    const root = batchRoot();
    addJob(root, "a", "done");
    openBatch(root, "b-1");
    expect(await notifyBatchIfDone(root, "b-1", notify)).toBe(false);
    expect(await notifyBatchIfDone(root, "b-1", notify, Date.now() + BATCH_OPEN_STALE_MS + 1000)).toBe(true);
    const closed = batchRoot();
    addJob(closed, "a", "done");
    openBatch(closed, "b-1");
    closeBatch(closed, "b-1", true);
    expect(await notifyBatchIfDone(closed, "b-1", notify)).toBe(true);
    expect(posted).toHaveLength(2);
  });
  it("posts none while a command shows one of the jobs, and none when only cancelled", async () => {
    const root = batchRoot();
    const dir = addJob(root, "a", "done");
    touch(path.join(dir, "viewing"));
    expect(await notifyBatchIfDone(root, "b-1", notify)).toBe(false);
    const cancelled = batchRoot();
    addJob(cancelled, "a", "cancelled");
    expect(await notifyBatchIfDone(cancelled, "b-1", notify)).toBe(false);
    expect(posted).toEqual([]);
  });
  it("words only what is there", () => {
    expect(batchFinishedText({ saved: 9, failed: 0 })).toBe("Batch finished · 9 saved");
    expect(batchFinishedText({ saved: 0, failed: 2 })).toBe("Batch finished · 2 failed");
    expect(batchFinishedText({ saved: 0, failed: 0 })).toBeUndefined();
  });
  it("removes the batch's folder when nothing was queued", () => {
    const root = batchRoot();
    openBatch(root, "b-1");
    closeBatch(root, "b-1", false);
    expect(fs.readdirSync(root)).toEqual([]);
  });
});

describe("the worker's batch notification", () => {
  const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
  const posted: string[][] = [];
  const deps = {
    notify: async (title: string, message: string) => {
      posted.push([title, message]);
    },
  };
  function runnable(root: string, batch: Partial<NonNullable<JobSpec["batch"]>> = {}) {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "batch-out-"));
    const dir = createJobDir(root, "last");
    writeJsonAtomic(
      path.join(dir, "job.json"),
      batchSpec(
        "last",
        "https://example.com/last",
        {
          binaryPath: FAKE,
          init: { kind: "video", url: "https://example.com/last", folder: out },
          options: {
            url: "https://example.com/last",
            format: "best#mp4",
            outputTemplate: path.join(out, "%(title)s.%(ext)s"),
            ffmpegPath: "ffmpeg",
          },
        },
        batch,
      ),
    );
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Last.mp4")}`;
    return dir;
  }
  beforeEach(() => {
    posted.length = 0;
    for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
  });

  it("is posted by the worker that ends the batch's last job, and not job by job", async () => {
    const root = batchRoot();
    addJob(root, "a", "failed");
    await runJob(runnable(root), deps);
    expect(posted).toEqual([["The Downloader", "Batch finished · 1 saved, 1 failed"]]);
  });
  it("is not posted while another job of the batch waits", async () => {
    const root = batchRoot();
    addJob(root, "a", "queued");
    await runJob(runnable(root), deps);
    expect(posted).toEqual([]);
  });
  it("is not posted when the notification preference was off", async () => {
    const root = batchRoot();
    addJob(root, "a", "done", { notify: false });
    await runJob(runnable(root, { notify: false }), deps);
    expect(posted).toEqual([]);
  });
  it("is not posted while a command views the job", async () => {
    const root = batchRoot();
    const dir = runnable(root);
    touch(path.join(dir, "viewing"));
    await runJob(dir, deps);
    expect(posted).toEqual([]);
  });
});

describe("a batch video that turns out to be a list", () => {
  const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
  beforeEach(() => {
    for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
  });
  async function run(stdout: string[]) {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), "batch-list-"));
    const s = settings({ folder: out, archiveFor: () => path.join(out, "archive.txt") });
    const link = classify("https://vimeo.com/showcase/1");
    const job = batchJob({ link, settings: s, media: "prefs", rateCheck: allowed(), tag: tagFor(s, link.site) }) as Extract<
      NewJob,
      { kind: "video" }
    >;
    const file = path.join(out, "First (1).mp4");
    process.env.FAKE_STDOUT = [...stdout, `THE-DOWNLOADER-FILEPATH:${file}`].join("\n");
    // yt-dlp ends with 101 once `--max-downloads 1` is reached, list or not.
    process.env.FAKE_EXIT = "101";
    const value = await runVideoDownload(FAKE, { ...job.options, url: link.url }, () => undefined);
    return describeVideoOutcome({
      outcome: { ok: true, value },
      savedCount: value.files.length,
      list: job.list,
      noun: job.noun,
      verb: job.verb,
      folder: out,
    });
  }
  it("saves its first video and says there are more", async () => {
    const said = await run(["[download] Downloading item 1 of 5"]);
    expect(said).toMatchObject({ status: "done", title: "Playlist Downloaded" });
    expect(said.message).toBe("1 of 5 videos saved. Run it again for the next ones (4 left).");
  });
  it("is a plain download when the link is one video", async () => {
    const said = await run([]);
    expect(said).toMatchObject({ status: "done", title: "Downloaded", message: "First (1).mp4" });
  });
});

// Review fixes: the links found in quotes and emphasis, the cap at the start, and the notification after an end with no
// worker to post it.
describe("extractLinks around quotes and emphasis", () => {
  it("keeps an apostrophe inside a link", () => {
    expect(extractLinks("https://en.wikipedia.org/wiki/Conan_O'Brien")).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
    expect(extractLinks("See https://en.wikipedia.org/wiki/Conan_O'Brien.")).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
  });
  it("drops the quotes a link is wrapped in", () => {
    expect(extractLinks(`'https://en.wikipedia.org/wiki/Conan_O'Brien'`)).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
    expect(extractLinks(`"https://en.wikipedia.org/wiki/Conan_O'Brien"`)).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
    expect(extractLinks(`'https://example.com/a', 'https://example.com/b'.`)).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
    expect(extractLinks(`"https://example.com/c"`)).toEqual(["https://example.com/c"]);
  });
  it("drops emphasis only when the same characters open the link", () => {
    expect(extractLinks("_https://example.com/a_")).toEqual(["https://example.com/a"]);
    expect(extractLinks("*https://example.com/b*")).toEqual(["https://example.com/b"]);
    expect(extractLinks("**https://example.com/c**.")).toEqual(["https://example.com/c"]);
    expect(extractLinks("_*https://example.com/d*_")).toEqual(["https://example.com/d"]);
    // A link's own last character, with nothing opening it so.
    expect(extractLinks("https://example.com/e_")).toEqual(["https://example.com/e_"]);
    expect(extractLinks("https://example.com/f*")).toEqual(["https://example.com/f*"]);
  });
  it("keeps a link's own balanced parentheses and drops a closing one after it", () => {
    expect(extractLinks("https://en.wikipedia.org/wiki/Mercury_(planet)")).toEqual([
      "https://en.wikipedia.org/wiki/Mercury_(planet)",
    ]);
    expect(extractLinks("(see https://example.com/g).")).toEqual(["https://example.com/g"]);
    expect(extractLinks("(see https://en.wikipedia.org/wiki/Mercury_(planet)).")).toEqual([
      "https://en.wikipedia.org/wiki/Mercury_(planet)",
    ]);
  });
});

describe("extractLinks in lists, quotes, possessives and words", () => {
  it("splits a quoted list into its links", () => {
    expect(extractLinks(`['https://youtu.be/aaa','https://youtu.be/bbb']`)).toEqual([
      "https://youtu.be/aaa",
      "https://youtu.be/bbb",
    ]);
    expect(extractLinks(`["https://a.example/x","https://b.example/y"]`)).toEqual([
      "https://a.example/x",
      "https://b.example/y",
    ]);
    expect(extractLinks(`'https://a.example/x' 'https://b.example/y'`)).toEqual([
      "https://a.example/x",
      "https://b.example/y",
    ]);
  });
  it("ends a link opened by a quote at the matching closing quote", () => {
    // A straight apostrophe followed by a letter or digit is the link's own (`'…/Conan_O'Brien'`), so the closing quote
    // here is followed by punctuation.
    for (const [open, close] of [
      ["'", "'"],
      ['"', '"'],
      ["‘", "’"],
      ["“", "”"],
      ["`", "`"],
    ]) {
      expect(extractLinks(`${open}https://a.example/x${close};x https://b.example/y`)).toEqual([
        "https://a.example/x",
        "https://b.example/y",
      ]);
    }
  });
  it("keeps an apostrophe a link not opened by a quote has", () => {
    expect(extractLinks("See https://en.wikipedia.org/wiki/Conan_O'Brien today")).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
  });
  it("drops a possessive right after a link", () => {
    expect(extractLinks("See https://www.youtube.com/watch?v=abc's comments")).toEqual([
      "https://www.youtube.com/watch?v=abc",
    ]);
    expect(extractLinks("See https://www.youtube.com/watch?v=abc’s comments")).toEqual([
      "https://www.youtube.com/watch?v=abc",
    ]);
    expect(extractLinks("https://en.wikipedia.org/wiki/Conan_O'Brien's show.")).toEqual([
      "https://en.wikipedia.org/wiki/Conan_O'Brien",
    ]);
  });
  it("reads emphasis only where a word cannot go on", () => {
    expect(extractLinks("x_https://e.com/a_")).toEqual(["https://e.com/a_"]);
    expect(extractLinks("x*https://e.com/a*")).toEqual(["https://e.com/a*"]);
    expect(extractLinks("_https://e.com/a_")).toEqual(["https://e.com/a"]);
    expect(extractLinks("*https://e.com/a*")).toEqual(["https://e.com/a"]);
    expect(extractLinks("**https://e.com/a**")).toEqual(["https://e.com/a"]);
    expect(extractLinks("see (_https://e.com/a_)")).toEqual(["https://e.com/a"]);
  });
  it("still reads Markdown, brackets and punctuation after a link", () => {
    expect(extractLinks("[t](https://e.com/a_(b))")).toEqual(["https://e.com/a_(b)"]);
    expect(extractLinks("<https://e.com/a>")).toEqual(["https://e.com/a"]);
    expect(extractLinks("https://en.wikipedia.org/wiki/Foo_(bar)")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
    for (const after of [").", ",", ";", ":", "!", "?"]) {
      expect(extractLinks(`(x https://e.com/a${after} y`)).toEqual(["https://e.com/a"]);
    }
  });
  it("keeps commas inside a query and splits links joined by a comma", () => {
    expect(extractLinks("https://e.com/a?ids=1,2,3")).toEqual(["https://e.com/a?ids=1,2,3"]);
    expect(extractLinks("https://e.com/a?ids=1,2,3, then")).toEqual(["https://e.com/a?ids=1,2,3"]);
    expect(extractLinks("https://a.example/x,https://b.example/y")).toEqual([
      "https://a.example/x",
      "https://b.example/y",
    ]);
  });
});

describe("queueBatch and the cap", () => {
  const effects = () => {
    const started: string[] = [];
    let touched = 0;
    return {
      started,
      touched: () => touched,
      o: {
        build: (link: { url: string }) =>
          ({ kind: "website", init: { kind: "website", url: link.url, folder: "/out" } }) as unknown as NewJob,
        reserve: async () => allowed(),
        start: async (job: NewJob) => {
          started.push(job.init.url);
          return { runId: "r", dir: "/d" };
        },
        giveBack: async () => undefined,
        letGo: () => undefined,
        onLink: () => {
          touched++;
        },
      },
    };
  };
  const pages = (n: number) => Array.from({ length: n }, (_, i) => classify(`https://example.com/p${i}`));

  it("queues nothing when there are more links than the cap, whatever the view passed", async () => {
    const e = effects();
    const error = await queueBatch(pages(40), { ...e.o, cap: 20 }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(BatchTooLargeError);
    expect((error as Error).message).toBe("Up to 20 links at once (Limits: Links per Batch).");
    expect(e.started).toEqual([]);
  });
  it("queues up to the cap, and all without one", async () => {
    const e = effects();
    expect((await queueBatch(pages(20), { ...e.o, cap: 20 })).queued).toBe(20);
    expect((await queueBatch(pages(25), { ...e.o, cap: undefined })).queued).toBe(25);
  });
  it("keeps the batch's open mark fresh link by link", async () => {
    const e = effects();
    await queueBatch(pages(3), e.o);
    expect(e.touched()).toBe(3);
  });
});

describe("the batch notification after an end with no worker", () => {
  const posted: string[][] = [];
  const notify = async (title: string, message: string) => {
    posted.push([title, message]);
  };
  beforeEach(() => {
    posted.length = 0;
  });
  function rootWithBatch() {
    const root = batchRoot();
    openBatch(root, "b-1");
    closeBatch(root, "b-1", true);
    return root;
  }

  it("goes stale a minute after the command last touched its open mark", async () => {
    const root = batchRoot();
    addJob(root, "a", "done");
    openBatch(root, "b-1");
    expect(await notifyBatchIfDone(root, "b-1", notify, Date.now() + 30_000)).toBe(false);
    expect(await notifyBatchIfDone(root, "b-1", notify, Date.now() + 61_000)).toBe(true);
  });
  it("is posted by the settle step once the last job is removed from the queue", async () => {
    const root = rootWithBatch();
    addJob(root, "a", "done");
    const waiting = addJob(root, "b", "queued");
    // Remove from Queue: a stop of a waiting job, which no worker answers.
    await stopJob(waiting);
    expect(batchesNotYetTold(root)).toEqual(["b-1"]);
    await settleFinishedJobs({ jobsRoot: root, workerPath: "/none" }, Date.now(), { notify });
    expect(posted).toEqual([["The Downloader", "Batch finished · 1 saved"]]);
    // Once.
    await settleFinishedJobs({ jobsRoot: root, workerPath: "/none" }, Date.now(), { notify });
    expect(posted).toHaveLength(1);
    expect(batchesNotYetTold(root)).toEqual([]);
  });
  it("is posted once a command that showed a job has gone, by a later settle", async () => {
    const root = rootWithBatch();
    const dir = addJob(root, "a", "done");
    touch(path.join(dir, "viewing"));
    const env = { jobsRoot: root, workerPath: "/none" };
    await settleFinishedJobs(env, Date.now(), { notify });
    expect(posted).toEqual([]);
    await settleFinishedJobs(env, Date.now() + 60_000, { notify });
    expect(posted).toEqual([["The Downloader", "Batch finished · 1 saved"]]);
  });
  it("is marked as told without a notification by a settle in a view that shows it", async () => {
    const root = rootWithBatch();
    addJob(root, "a", "done");
    const env = { jobsRoot: root, workerPath: "/none" };
    await settleFinishedJobs(env, Date.now(), { notify, seen: (id) => id === "other" });
    expect(posted).toHaveLength(1);
    const shown = rootWithBatch();
    addJob(shown, "a", "done");
    await settleFinishedJobs({ jobsRoot: shown, workerPath: "/none" }, Date.now(), { notify, seen: () => true });
    await settleFinishedJobs({ jobsRoot: shown, workerPath: "/none" }, Date.now(), { notify });
    expect(posted).toHaveLength(1);
  });
});

describe("a watcher of a job a site's block held", () => {
  it("rejects with the pause's reason, and the tool and toast say the site refuses", async () => {
    const root = batchRoot();
    const dir = addJob(root, "a", "queued");
    expect(await pauseQueuedForSite(root, "example.com")).toBe(1);
    const error = (await watchJob(dir, { whenPaused: "reject" }).catch((e: unknown) => e)) as PausedJobError;
    expect(error).toBeInstanceOf(PausedJobError);
    expect(error.reason).toBe("blocked");
    expect(pausedToolText(error.reason)).toBe(
      "The site is refusing downloads for now, so this download is held in Download History and is not finished. It can be resumed there later.",
    );
    expect(pausedToolText("user")).toBe(PAUSED_TOOL_TEXT);
    expect(pausedToastText("blocked")).toEqual({
      ok: false,
      title: "Site Refusing Downloads",
      message: "The download is held in Download History. Resume it there later.",
    });
    expect(pausedToastText("user")).toEqual({ ok: true, title: "Paused", message: "Resume it in Download History." });
    // Nothing a tool or toast says points at a way around the block.
    for (const text of [pausedToolText("blocked"), pausedToastText("blocked").message]) {
      expect(text).not.toMatch(/cookie|sign in|log in|login/i);
    }
  });
  it("rejects with the person's reason for their own pause", async () => {
    const root = batchRoot();
    const dir = addJob(root, "a", "paused");
    const error = (await watchJob(dir, { whenPaused: "reject" }).catch((e: unknown) => e)) as PausedJobError;
    expect(error.reason).toBe("user");
  });
});

describe("Pause All and Resume from what is on disk", () => {
  function running(root: string, runId: string) {
    const dir = addJob(root, runId, "queued");
    // Started a moment ago, as a pump starts it: running until its worker writes a state.
    writeJsonAtomic(path.join(dir, STARTED_FILE), { schema: 1, at: Date.now() });
    fs.rmSync(path.join(dir, QUEUED_FILE));
    return dir;
  }

  it("pauses a job queued a moment ago, and one queued while it paused the running ones", async () => {
    const root = batchRoot();
    // Under a second old: no list shows it yet.
    const fresh = addJob(root, "q1", "queued");
    const run = running(root, "r1");
    let late = "";
    const order: string[] = [];
    const said = await pauseEverything(root, {
      pause: async (dir) => {
        order.push(path.basename(dir));
        if (dir === run) {
          // Queued while the running one was being paused.
          late = addJob(root, "q2", "queued");
          writeJsonAtomic(path.join(dir, PAUSED_FILE), { schema: 1, at: Date.now(), reason: "user" });
          return "paused";
        }
        return pauseJob(dir);
      },
    });
    expect(order).toEqual(["q1", "r1", "q2"]);
    expect(said).toEqual({ paused: 3, failed: 0, tried: 3 });
    for (const dir of [fresh, late]) expect(fs.existsSync(path.join(dir, PAUSED_FILE))).toBe(true);
  });
  it("says nothing when there is nothing to pause", async () => {
    const root = batchRoot();
    addJob(root, "a", "done");
    let started = false;
    const said = await pauseEverything(root, { pause: pauseJob, onStart: () => void (started = true) });
    expect(said.tried).toBe(0);
    expect(started).toBe(false);
  });
  it("settles once before any resume is judged", async () => {
    let cooldown = false;
    const steps: string[] = [];
    const said = await resumeInTurn(["a", "b"], {
      settle: async () => {
        steps.push("settle");
        // The settle records the block a job ended with a moment ago.
        cooldown = true;
      },
      resumeOne: async (job) => {
        steps.push(job);
        return cooldown ? { title: "YouTube Cooldown Active", message: "Try again in 10 minutes." } : undefined;
      },
    });
    expect(steps).toEqual(["settle", "a", "b"]);
    expect(said.resumed).toBe(0);
    expect(said.refused).toHaveLength(2);
  });
  it("resumes a job no cooldown judges before the settle, and settles once, before the first one it judges", async () => {
    const steps: string[] = [];
    const run = (jobs: string[]) =>
      resumeInTurn(jobs, {
        settle: async () => void steps.push("settle"),
        resumeOne: async (job) => void steps.push(job),
        gated: (job) => job.startsWith("yt"),
      });
    await run(["page", "yt-a", "yt-b"]);
    expect(steps).toEqual(["page", "settle", "yt-a", "yt-b"]);
    steps.length = 0;
    // Nothing judged: the settle still comes, after the resumes.
    await run(["page", "gallery"]);
    expect(steps).toEqual(["page", "gallery", "settle"]);
  });
});
