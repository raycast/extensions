// tests/worker-runners.test.ts
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  GalleryJobSpec,
  JobResult,
  JobSpec,
  JobState,
  ThumbnailJobSpec,
  TranscriptJobSpec,
  WebsiteJobSpec,
  createJobDir,
  jobsRoot,
  readJson,
  touch,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { AbortError } from "../src/lib/run";
import { RunnerDeps } from "../src/worker/runners";
import { runJob } from "../src/worker/run-job";

const GALLERY = path.resolve("tests/fixtures/fake-gallery-dl.mjs");
const MONOLITH = path.resolve("tests/fixtures/fake-monolith.mjs");
const YTDLP = path.resolve("tests/fixtures/fake-ytdlp.mjs");
const CAPTIONS = path.resolve("tests/fixtures/fake-captions.mjs");
const PAGE = "https://example.com/page";

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

type Base = Pick<JobSpec, "schema" | "runId" | "key" | "createdAt" | "init" | "notify">;
type KindPart =
  | Omit<GalleryJobSpec, keyof Base>
  | Omit<WebsiteJobSpec, keyof Base>
  | Omit<ThumbnailJobSpec, keyof Base>
  | Omit<TranscriptJobSpec, keyof Base>;

/** A job folder holding `part`'s order, and the folder it saves into. */
function job(make: (folder: string) => KindPart) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "runner-out-"));
  const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "runner-job-"))), "run-1");
  const part = make(folder);
  const spec = {
    schema: 1,
    runId: "run-1",
    key: "k",
    createdAt: Date.now(),
    init: { kind: part.kind, url: PAGE, folder },
    notify: true,
    ...part,
  } as JobSpec;
  writeJsonAtomic(path.join(dir, "job.json"), spec);
  return { dir, folder };
}

const gallery = (folder: string): KindPart => ({
  kind: "gallery",
  binaryPath: GALLERY,
  options: { url: PAGE, destination: folder },
  titles: { done: "Gallery Downloaded", failed: "Gallery Download Failed" },
  loginHint: "Set Browser Cookies.",
});
const website =
  (save: WebsiteJobSpec["save"], linked?: WebsiteJobSpec["linked"]) =>
  (folder: string): KindPart => ({
    kind: "website",
    url: PAGE,
    folder,
    save,
    ...(linked ? { linked } : {}),
    titles: { done: "Webpage Saved", failed: "Save Failed" },
  });
const html: WebsiteJobSpec["save"] = { mode: "html", binaryPath: MONOLITH, noJavaScript: false, idleMs: 10_000 };
const transcript = (language: string) => (folder: string) =>
  ({
    kind: "transcript",
    url: PAGE,
    folder,
    language,
    tools: {
      ytdlPath: CAPTIONS,
      // Only checked for existence: the fake never calls it.
      ffmpegPath: CAPTIONS,
      denoPath: path.join(os.tmpdir(), "no-such-deno"),
      forceIpv4: false,
      idleMs: 10_000,
    },
  }) satisfies KindPart;

const notes: string[][] = [];
const run = (dir: string, runners?: RunnerDeps) =>
  runJob(dir, {
    notify: async (title, message) => {
      notes.push([title, message]);
    },
    runners,
  });
const resultOf = (dir: string) => readJson<JobResult>(path.join(dir, "result.json"))!;
const stateOf = (dir: string) => readJson<JobState>(path.join(dir, "state.json"));

/** The first state that passes `test`, polled while the job runs (bounded, so a failure ends). */
async function stateWhen(dir: string, test: (state: JobState) => boolean): Promise<JobState | undefined> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const state = stateOf(dir);
    if (state && test(state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return undefined;
}

/** Resolves once `signal` is aborted. */
const aborted = (signal: AbortSignal | undefined) =>
  new Promise<void>((resolve) => {
    if (!signal || signal.aborted) return resolve();
    signal.addEventListener("abort", () => resolve(), { once: true });
  });

describe("the worker's runners", () => {
  it("counts a gallery's files", async () => {
    notes.length = 0;
    const { dir } = job(gallery);
    process.env.FAKE_FILES = "3";
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toEqual({ ok: true, value: { files: 3 } });
    expect(result.savedCount).toBe(3);
    expect(result.snapshot.items).toBe(3);
    expect(notes).toEqual([["The Downloader", "Gallery Downloaded · 3 files"]]);
  });

  it("keeps the count of a gallery that failed half way", async () => {
    const { dir } = job(gallery);
    process.env.FAKE_FILES = "2";
    process.env.FAKE_EXIT = "1";
    process.env.FAKE_STDERR = "HTTP Error 500";
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: false, error: { name: "GalleryDownloadError", files: 2 } });
    expect(result.savedCount).toBe(2);
  });

  it("runs a picked gallery with only its positions and no linked galleries", async () => {
    const argsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "runner-args-")), "args.jsonl");
    process.env.FAKE_ARGS = argsFile;
    process.env.FAKE_FILES = "3";
    const { dir, folder } = job((out) => {
      const part = gallery(out) as Omit<GalleryJobSpec, keyof Base>;
      return { ...part, options: { ...part.options, maxFiles: 60, sleep: "1-3", items: [7, 2, 8, 9] } };
    });
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toEqual({ ok: true, value: { files: 3 } });
    expect(
      fs
        .readFileSync(argsFile, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line)),
    ).toEqual([
      ["-d", folder, "--range", "2,7-9", "--chapter-filter", "False", "--filter", "True", "--sleep", "1-3", PAGE],
    ]);
  });

  it("fails a picked gallery whose order lost its positions instead of downloading all of it", async () => {
    const argsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "runner-args-")), "args.jsonl");
    process.env.FAKE_ARGS = argsFile;
    const { dir } = job((out) => {
      const part = gallery(out) as Omit<GalleryJobSpec, keyof Base>;
      return { ...part, options: { ...part.options, items: [] } };
    });
    await run(dir);
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { message: /No gallery items were picked/ } });
    expect(fs.existsSync(argsFile)).toBe(false);
  });

  it("stops a gallery when the stop file appears", async () => {
    notes.length = 0;
    const { dir } = job(gallery);
    process.env.FAKE_FILES = "1000";
    process.env.FAKE_DELAY_MS = "50";
    const stop = (async () => {
      await stateWhen(dir, (state) => state.snapshot.items >= 1);
      touch(path.join(dir, "stop"));
    })();
    await run(dir);
    await stop;
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(result.savedCount).toBeGreaterThanOrEqual(1);
    expect(notes).toEqual([]);
  }, 15000);

  it("saves a page as HTML under a reserved name", async () => {
    const { dir, folder } = job(website(html));
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome.ok).toBe(true);
    const value = (result.outcome as { value: { filePath: string } }).value;
    expect(fs.readFileSync(value.filePath, "utf8")).toContain("<html>");
    expect(path.dirname(value.filePath)).toBe(folder);
    expect(path.basename(value.filePath)).toBe("example.com-page.html");
    expect(result.savedCount).toBe(1);
  });

  it("lists the reserved HTML file as cleanup while monolith runs, and nothing once it is done", async () => {
    const { dir, folder } = job(website(html));
    process.env.FAKE_HANG_MS = "1500";
    const during = stateWhen(dir, (state) => state.cleanup.extras.length > 0 && state.children.length > 0);
    await run(dir);
    const running = await during;
    expect(running?.cleanup.extras).toEqual([path.join(folder, "example.com-page.html")]);
    const final = stateOf(dir)!;
    expect(final.children).toEqual([]);
    expect(final.cleanup.extras).toEqual([]);
    expect(resultOf(dir).outcome.ok).toBe(true);
  }, 15000);

  it("saves a note and its linked files through the page savers", async () => {
    const files = [
      { url: "https://example.com/a.pdf", name: "a.pdf", label: "" },
      { url: "https://example.com/b.pdf", name: "b.pdf", label: "" },
    ];
    const { dir, folder } = job(website({ mode: "markdown", localImages: false }, { files }));
    const note = path.join(folder, "Note.md");
    let seen: { files?: unknown; page?: unknown; pageUrl?: string } = {};
    let listed: JobState | undefined;
    await run(dir, {
      savePageAsMarkdown: async (url, into, options) => {
        fs.writeFileSync(path.join(into, "Note.md"), "# Note\n");
        options?.onWritten?.(note);
        return { filePath: note, title: "Note" };
      },
      attachLinkedFiles: async (page, picked, options) => {
        seen = { page, files: picked, pageUrl: options?.pageUrl };
        options?.onProgress?.({ index: 1, total: 2, name: "a.pdf" });
        listed = await stateWhen(dir, (state) => state.cleanup.extras.length > 0);
        return { saved: 2, total: 2, failed: [] };
      },
    });
    const result = resultOf(dir);
    expect(result.outcome).toEqual({
      ok: true,
      value: { filePath: note, title: "Note", linked: { saved: 2, total: 2, failed: [] } },
    });
    expect(result.savedCount).toBe(1);
    expect(result.snapshot.detail).toBe("Linked file 1 of 2: a.pdf");
    expect(seen).toEqual({ page: { filePath: note, markdown: true }, files, pageUrl: PAGE });
    expect(listed?.cleanup.extras).toEqual([note]);
    expect(stateOf(dir)!.cleanup.extras).toEqual([]);
  }, 15000);

  it("leaves nothing listed for cleanup after a stopped note save", async () => {
    const { dir, folder } = job(website({ mode: "markdown", localImages: true }));
    const note = path.join(folder, "Note.md");
    const stop = (async () => {
      await stateWhen(dir, (state) => state.cleanup.extras.includes(note));
      touch(path.join(dir, "stop"));
    })();
    await run(dir, {
      savePageAsMarkdown: async (url, into, options) => {
        fs.writeFileSync(note, "# Note\n");
        options?.onWritten?.(note);
        await aborted(options?.signal);
        fs.rmSync(note, { force: true });
        throw new AbortError();
      },
    });
    await stop;
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(stateOf(dir)!.cleanup.extras).toEqual([]);
    expect(fs.existsSync(note)).toBe(false);
  }, 15000);

  it("saves a thumbnail and reports its path", async () => {
    const { dir, folder } = job((folder) => ({
      kind: "thumbnail",
      binaryPath: YTDLP,
      options: { url: PAGE, outputTemplate: path.join(folder, "%(title)s.%(ext)s") },
    }));
    const image = path.join(folder, "Clip.jpg");
    process.env.FAKE_TOUCH = JSON.stringify([image]);
    process.env.FAKE_STDOUT = `[info] Writing video thumbnail 1 to: ${image}`;
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toEqual({ ok: true, value: { filePath: image } });
    expect(result.savedCount).toBe(1);
  });

  it("saves a transcript into the chosen folder and keeps its scratch files in the job folder", async () => {
    const { dir, folder } = job(transcript("en"));
    const seen = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "captions-seen-")), "dir");
    process.env.FAKE_SEEN = seen;
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: true, value: { title: "AB Talk" } });
    const value = (result.outcome as { value: { filePath: string } }).value;
    expect(path.dirname(value.filePath)).toBe(folder);
    expect(fs.readFileSync(value.filePath, "utf8")).toContain("hello world");
    expect(path.dirname(fs.readFileSync(seen, "utf8"))).toBe(dir);
    expect(fs.readdirSync(folder)).toEqual([path.basename(value.filePath)]);
    expect(result.savedCount).toBe(1);
  });

  it("reports missing captions with their reason", async () => {
    const { dir } = job(transcript("de"));
    // No spoken language: a video spoken in English would fall back to its English captions.
    process.env.FAKE_INFO = '{"id":"abc","title":"A/B: Talk","subtitles":{"en":[{}]}}';
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: false, error: { name: "NoTranscriptError", reason: "language" } });
    expect(result.savedCount).toBe(0);
  });

  it("records each tool it starts as a child and none once it is done", async () => {
    const { dir } = job(gallery);
    process.env.FAKE_FILES = "10";
    process.env.FAKE_DELAY_MS = "100";
    const during = stateWhen(dir, (state) => state.children.length > 0);
    await run(dir);
    const running = await during;
    expect(running?.children).toHaveLength(1);
    expect(running?.children[0].startedAt).not.toBe("");
    expect(stateOf(dir)!.children).toEqual([]);
    expect(resultOf(dir).outcome).toEqual({ ok: true, value: { files: 10 } });
  }, 15000);
});
