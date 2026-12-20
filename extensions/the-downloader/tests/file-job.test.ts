import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  FileJobSpec,
  FileValue,
  JOB_FILE,
  JobResult,
  JobState,
  PAUSED_FILE,
  PausedMarker,
  RESULT_FILE,
  STATE_FILE,
  STOP_FILE,
  isPausableSpec,
  jobKey,
  readJson,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { batchFinishedText } from "../src/lib/jobs/batch-notify";
import { queueOverlay, readJob, reconcileDeadJob, stopJob } from "../src/lib/jobs/client";
import { pausedToastText, pausedToolText, queueText, viewQueueActions } from "../src/lib/jobs/queue-view";
import { describeJobOutcome } from "../src/lib/job-outcome";
import { jobToast } from "../src/lib/jobs/job-progress";
import { DownloadSession } from "../src/lib/download-session";
import { RESUME_NOTE } from "../src/lib/direct-download";
import { AbortError } from "../src/lib/run";
import { classify } from "../src/lib/batch";
import { BatchSettings, batchJob, batchTag } from "../src/lib/jobs/batch-jobs";
import { defaultPageSave } from "../src/lib/download-parts";
import type { RateLimitCheck } from "../src/lib/rate-limit";
import { INTERRUPTED_NOTICE, runJob } from "../src/worker/run-job";

// A direct file through the worker's runJob, in this process, against a server this file starts on 127.0.0.1.

let server: http.Server;
let port = 0;
let body: Buffer;
let down = false;
let delayMs = 0;
let cutOnce = false;
let html = false;
let ranges: (string | undefined)[] = [];
let root: string;
let folder: string;
let dir: string;

const runners = {
  fileFetch: { allowAddress: (ip: string) => ip === "127.0.0.1" },
  fileTiming: { waitsMs: [5, 5, 5, 5, 5], idleMs: 500 },
};
const sha = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(async () => {
  server = http.createServer((req, res) => {
    ranges.push(req.headers.range as string | undefined);
    if (down) {
      res.writeHead(503);
      return res.end();
    }
    if (html) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end("<html><title>About the file</title><body>A page about the file.</body></html>");
    }
    const m = /^bytes=(\d+)-$/.exec(String(req.headers.range ?? ""));
    const start = m ? Number(m[1]) : 0;
    const part = body.subarray(start);
    res.writeHead(m ? 206 : 200, {
      "content-type": "application/zip",
      "content-length": part.length,
      etag: '"x"',
      ...(m ? { "content-range": `bytes ${start}-${body.length - 1}/${body.length}` } : {}),
    });
    let at = 0;
    const cut = cutOnce ? 256 * 1024 : undefined;
    cutOnce = false;
    const pump = () => {
      if (res.destroyed) return;
      if (cut !== undefined && at >= cut) return res.socket?.destroy();
      if (at >= part.length) return res.end();
      const end = Math.min(part.length, at + 32 * 1024, cut ?? Infinity);
      res.write(part.subarray(at, end));
      at = end;
      if (delayMs) setTimeout(pump, delayMs);
      else setImmediate(pump);
    };
    pump();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "file-job-"));
  folder = path.join(root, "Downloads");
  fs.mkdirSync(folder);
  body = crypto.randomBytes(2 * 1024 * 1024 + 7);
  down = false;
  delayMs = 0;
  cutOnce = false;
  html = false;
  ranges = [];
  dir = path.join(root, "jobs", "run-1");
  fs.mkdirSync(dir, { recursive: true });
  const url = `http://127.0.0.1:${port}/dl/archive.zip`;
  const spec: FileJobSpec = {
    schema: 1,
    runId: "run-1",
    key: jobKey({ kind: "file", url, folder }),
    createdAt: Date.now(),
    init: { kind: "file", url, folder },
    notify: true,
    kind: "file",
    url,
    folder,
    titles: { done: "File Downloaded", failed: "Download Failed" },
  };
  writeJsonAtomic(path.join(dir, JOB_FILE), spec);
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const spec = () => readJson<FileJobSpec>(path.join(dir, JOB_FILE)) as FileJobSpec;
const state = () => readJson<JobState>(path.join(dir, STATE_FILE));
const result = () => readJson<JobResult>(path.join(dir, RESULT_FILE));
const partPath = () => path.join(folder, "archive.zip.part");
const partSize = () => fs.statSync(partPath(), { throwIfNoEntry: false })?.size ?? 0;

async function waitFor(check: () => boolean, ms = 10_000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await sleep(10);
  }
}

describe("a file job in the worker", () => {
  it("is pausable, and its finished run says what it saved", async () => {
    expect(isPausableSpec(spec())).toBe(true);
    const told: string[] = [];
    await runJob(dir, { runners, notify: async (_t, m) => void told.push(m) });
    const r = result();
    expect(r?.outcome.ok).toBe(true);
    const value = (r?.outcome as { value: FileValue }).value;
    expect(value.filePath).toBe(path.join(folder, "archive.zip"));
    expect(sha(fs.readFileSync(value.filePath))).toBe(sha(body));
    expect(r?.savedCount).toBe(1);
    expect(r?.snapshot.title).toBe("archive.zip");
    expect(r?.snapshot.percent).toBe(100);
    expect(state()?.cleanup.parts).toBeUndefined();
    expect(describeJobOutcome(spec(), r as JobResult)).toEqual({
      status: "done",
      title: "File Downloaded",
      message: "archive.zip",
      filePath: value.filePath,
    });
    expect(told).toEqual(["File Downloaded · archive.zip"]);
  });

  it("goes on by itself after a cut connection", async () => {
    cutOnce = true;
    await runJob(dir, { runners, notify: async () => undefined });
    expect(ranges[1]).toMatch(/^bytes=\d+-$/);
    expect(sha(fs.readFileSync(path.join(folder, "archive.zip")))).toBe(sha(body));
  });

  it("keeps the part on the person's pause, names it for a stop, and a resumed run completes it", async () => {
    delayMs = 10;
    const running = runJob(dir, { runners, notify: async () => undefined });
    await waitFor(() => partSize() > 300_000);
    fs.writeFileSync(path.join(dir, STOP_FILE), "pause");
    await running;
    expect(readJson<PausedMarker>(path.join(dir, PAUSED_FILE))?.reason).toBe("user");
    expect(result()).toBeUndefined();
    expect(state()?.cleanup.parts).toEqual([partPath()]);
    expect(fs.existsSync(path.join(dir, RESUME_NOTE))).toBe(true);
    const size = partSize();
    // What resumeJob does to the folder before a pump starts a worker again.
    fs.rmSync(path.join(dir, PAUSED_FILE));
    fs.rmSync(path.join(dir, STOP_FILE));
    delayMs = 0;
    await runJob(dir, { runners, notify: async () => undefined });
    expect(ranges.at(-1)).toBe(`bytes=${size}-`);
    expect(result()?.outcome.ok).toBe(true);
    expect(sha(fs.readFileSync(path.join(folder, "archive.zip")))).toBe(sha(body));
    expect(fs.readdirSync(folder)).toEqual(["archive.zip"]);
  });

  it("pauses itself as interrupted when the connection stays lost, says so once, and a stop then removes the part", async () => {
    delayMs = 10;
    const told: string[] = [];
    const running = runJob(dir, { runners, notify: async (_t, m) => void told.push(m) });
    await waitFor(() => partSize() > 100_000);
    down = true;
    // The server is down: the open transfer is cut too.
    server.closeAllConnections();
    await running;
    expect(readJson<PausedMarker>(path.join(dir, PAUSED_FILE))?.reason).toBe("interrupted");
    expect(result()).toBeUndefined();
    expect(fs.existsSync(partPath())).toBe(true);
    expect(told).toEqual([INTERRUPTED_NOTICE]);

    const job = readJob(dir);
    expect(job && queueOverlay(job, "paused", [])).toEqual({ state: "paused", reason: "interrupted" });

    await stopJob(dir, { graceMs: 500 });
    expect(result()?.outcome).toEqual({ ok: false, error: { name: "AbortError", message: "aborted" } });
    expect(fs.readdirSync(folder)).toEqual([]);
  });

  it("is cleaned up as interrupted, its part removed, when its worker died", async () => {
    delayMs = 10;
    const running = runJob(dir, { runners, notify: async () => undefined });
    await waitFor(() => (state()?.cleanup.parts?.length ?? 0) > 0 && partSize() > 0);
    const last = state() as JobState;
    fs.writeFileSync(path.join(dir, STOP_FILE), "cancel");
    await running;
    // As a worker that died would have left it: its last state, an old heartbeat, a process that is not there.
    fs.rmSync(path.join(dir, RESULT_FILE), { force: true });
    fs.rmSync(path.join(dir, STOP_FILE), { force: true });
    fs.writeFileSync(partPath(), "left by the dead worker");
    writeJsonAtomic(path.join(dir, STATE_FILE), {
      ...last,
      heartbeatAt: 0,
      worker: { pid: 2 ** 22 - 1, startedAt: "x" },
      children: [],
    });
    const job = readJob(dir);
    expect(job).toBeDefined();
    const settled = await reconcileDeadJob(job!);
    expect(settled?.outcome.ok).toBe(false);
    expect(settled && !settled.outcome.ok && settled.outcome.error.name).toBe("InterruptedError");
    expect(fs.existsSync(partPath())).toBe(false);
  });
});

describe("a file link that answers with a web page", () => {
  /** Give the job the page fallback Fast Download and Download Links give it (Markdown into `notes`). */
  function withPage(save: NonNullable<FileJobSpec["page"]>["save"] = { mode: "markdown", localImages: false }) {
    const notes = path.join(root, "Notes");
    writeJsonAtomic(path.join(dir, JOB_FILE), {
      ...spec(),
      page: { folder: notes, format: "Markdown", save, titles: { done: "Saved", failed: "Save Failed" } },
    });
    return notes;
  }
  /** A stand-in for the Markdown save, which needs the network: writes a note and reports it, as the real one does. */
  const saver =
    (o: { wait?: boolean } = {}) =>
    async (url: string, folder: string, options: { signal?: AbortSignal; onWritten?: (file: string) => void } = {}) => {
      fs.mkdirSync(folder, { recursive: true });
      const filePath = path.join(folder, "About the file.md");
      fs.writeFileSync(filePath, `# About the file\n\n${url}\n`);
      options.onWritten?.(filePath);
      if (o.wait) {
        await new Promise<void>((resolve) => options.signal?.addEventListener("abort", () => resolve()));
        throw new AbortError();
      }
      return { filePath, title: "About the file", assets: undefined } as never;
    };

  it("is saved as the page by the fallback, inside the same job, and worded and recorded as a webpage", async () => {
    html = true;
    const notes = withPage();
    await runJob(dir, { runners: { ...runners, savePageAsMarkdown: saver() }, notify: async () => undefined });
    const r = result() as JobResult;
    expect(r.outcome.ok).toBe(true);
    const value = (r.outcome as { value: FileValue }).value;
    expect(value.page?.filePath).toBe(path.join(notes, "About the file.md"));
    expect(value.filePath).toBe(value.page?.filePath);
    expect(r.snapshot.kind).toBe("website");
    expect(r.snapshot.folder).toBe(notes);
    expect(describeJobOutcome(spec(), r)).toMatchObject({
      status: "done",
      title: "Saved",
      message: "About the file.md",
    });
    expect(fs.readdirSync(folder)).toEqual([]);
  });

  it("is saved as the page through the jobs Download Links and Fast Download build", async () => {
    html = true;
    const notes = path.join(root, "Notes");
    const url = spec().url;
    const settings = {
      folder,
      markdownFolder: notes,
      config: {
        videoMediaType: "video",
        videoQuality: "best",
        videoContainer: "mp4",
        audioFormat: "mp3",
        webpageSaveMode: "markdown",
      },
      webpage: { markdownImages: false, linkedFiles: false },
      tools: { ytdlp: "", ffmpeg: "", ffprobe: "", galleryDl: "", monolith: "" },
      idleMs: 1000,
      extrasOf: () => ({}) as never,
      galleryBrowser: { spec: "", label: "" },
      limits: false,
      gallery: {},
      archiveFor: () => undefined,
      notify: false,
    } as BatchSettings;
    const link = classify(url);
    const fromBatch = batchJob({
      link,
      settings,
      media: "prefs",
      rateCheck: { allowed: true, session: "guest" } as RateLimitCheck,
      tag: batchTag({ id: "b", size: 1, site: link.site, settings }),
    });
    // Fast Download's: the same saved defaults, through the same builder.
    const fromFast = defaultPageSave({
      mode: "markdown",
      markdownImages: false,
      linkedFiles: false,
      monolithPath: "",
      idleMs: 1000,
      folder,
      markdownFolder: notes,
    });
    expect(fromBatch.kind === "file" && fromBatch.page).toEqual(fromFast);
    writeJsonAtomic(path.join(dir, JOB_FILE), { ...spec(), ...fromBatch, batch: undefined, notify: false });
    await runJob(dir, { runners: { ...runners, savePageAsMarkdown: saver() }, notify: async () => undefined });
    const r = result() as JobResult;
    expect((r.outcome as { value: FileValue }).value.page?.filePath).toBe(path.join(notes, "About the file.md"));
    expect(describeJobOutcome(spec(), r).title).toBe("Saved");
  });

  it("fails with the web page message without a fallback (the form's File)", async () => {
    html = true;
    await runJob(dir, { runners, notify: async () => undefined });
    const r = result() as JobResult;
    expect(!r.outcome.ok && r.outcome.error.message).toBe("This link answers with a web page, not a file.");
  });

  it("fails in the usual missing-tool words when the saved mode needs a monolith that isn't there", async () => {
    html = true;
    withPage({ mode: "html", binaryPath: path.join(root, "no-monolith"), noJavaScript: false, idleMs: 1000 });
    await runJob(dir, { runners, notify: async () => undefined });
    const r = result() as JobResult;
    expect(!r.outcome.ok && r.outcome.error.message).toBe(
      "monolith is not installed. Open The Downloader to install it, then download again.",
    );
  });

  it("falls back after a pause too, leaving no part behind", async () => {
    withPage();
    delayMs = 10;
    const running = runJob(dir, {
      runners: { ...runners, savePageAsMarkdown: saver() },
      notify: async () => undefined,
    });
    await waitFor(() => partSize() > 100_000);
    fs.writeFileSync(path.join(dir, STOP_FILE), "pause");
    await running;
    fs.rmSync(path.join(dir, PAUSED_FILE));
    fs.rmSync(path.join(dir, STOP_FILE));
    html = true;
    await runJob(dir, { runners: { ...runners, savePageAsMarkdown: saver() }, notify: async () => undefined });
    expect(result()?.outcome.ok).toBe(true);
    expect(fs.readdirSync(folder)).toEqual([]);
    expect(fs.existsSync(path.join(dir, RESUME_NOTE))).toBe(false);
  });

  it("removes what the page save wrote on a stop during it", async () => {
    html = true;
    const notes = withPage();
    const running = runJob(dir, {
      runners: { ...runners, savePageAsMarkdown: saver({ wait: true }) },
      notify: async () => undefined,
    });
    await waitFor(
      () => fs.existsSync(path.join(notes, "About the file.md")) && (state()?.cleanup.extras.length ?? 0) > 0,
    );
    fs.writeFileSync(path.join(dir, STOP_FILE), "cancel");
    await running;
    expect(!result()?.outcome.ok && result()?.outcome.error.name).toBe("AbortError");
    expect(fs.readdirSync(notes)).toEqual([]);
  });
});

describe("the words for a download that paused itself", () => {
  it("say the connection was lost, in the row, the toast, the AI tools and the batch's notification", () => {
    expect(queueText({ state: "paused", reason: "interrupted" })).toBe("Paused · the connection was lost");
    expect(pausedToastText("interrupted")).toEqual({
      ok: false,
      title: "Download Paused",
      message: "The connection was lost. Resume it in Download History.",
    });
    expect(pausedToolText("interrupted")).toContain("connection was lost");
    expect(batchFinishedText({ saved: 2, failed: 0, interrupted: 1 })).toBe(
      "Batch finished · 2 saved, 1 paused: the connection was lost",
    );
  });

  it("show a file's progress and offer Pause while it runs", () => {
    const session = new DownloadSession({ kind: "file", url: "https://e.com/a.zip", folder: "/d" });
    session.ytdlp({ type: "progress", progress: { downloadedBytes: 500, totalBytes: 1000, percent: 50, speed: 100 } });
    const s = session.getSnapshot();
    expect(jobToast(s).message).toContain("50%");
    expect(viewQueueActions(s).pause).toBe(true);
    expect(jobToast({ ...s, percent: undefined, downloadedBytes: 5_000_000 }).message).toContain("5.00 MB");
  });
});
