// tests/worker-run-job.test.ts
import { describe, it, expect, afterEach } from "vitest";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createJobDir,
  jobsRoot,
  readJson,
  writeJsonAtomic,
  JobResult,
  JobState,
  VideoJobSpec,
  touch,
} from "../src/lib/jobs/files";
import { describeVideoOutcome } from "../src/lib/video-outcome";
import { endTools, runJob } from "../src/worker/run-job";
import { buildWorker } from "../scripts/build-worker.mjs";

const FAKE = path.resolve("tests/fixtures/fake-ytdlp.mjs");
afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

function job(patch: Partial<VideoJobSpec> = {}) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "job-out-"));
  const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "job-"))), "run-1");
  const spec: VideoJobSpec = {
    schema: 1,
    runId: "run-1",
    key: "k",
    kind: "video",
    createdAt: Date.now(),
    init: { kind: "video", url: "https://e.com/v", folder: out, title: "Clip" },
    binaryPath: FAKE,
    options: {
      url: "https://e.com/v",
      format: "best#mp4",
      outputTemplate: path.join(out, "%(title)s (%(id)s).%(ext)s"),
      ffmpegPath: "ffmpeg",
    },
    list: false,
    noun: "video",
    verb: "Download",
    notify: true,
    ...patch,
  };
  writeJsonAtomic(path.join(dir, "job.json"), spec);
  return { dir, out };
}
const notes: string[][] = [];
const deps = {
  notify: async (title: string, message: string) => {
    notes.push([title, message]);
  },
};

describe("runJob", () => {
  it("records the saved file and notifies", async () => {
    notes.length = 0;
    const { dir, out } = job();
    const file = path.join(out, "Clip (a).mp4");
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${file}`;
    await runJob(dir, deps);
    const result = readJson<JobResult>(path.join(dir, "result.json"))!;
    expect(result.outcome).toEqual({ ok: true, value: { filePath: file, files: [file] } });
    expect(result.savedCount).toBe(1);
    const state = readJson<JobState>(path.join(dir, "state.json"))!;
    expect(state.worker.pid).toBe(process.pid);
    // The run is over: the last state lists no tool and nothing to undo (the children are checked mid-run below).
    expect(state.children).toEqual([]);
    expect(state.cleanup).toEqual({ destinations: [], mergeTargets: [], extras: [], touched: [], shield: [] });
    expect(notes).toEqual([["The Downloader", "Downloaded · Clip (a).mp4"]]);
  });
  it("keeps the tool's error text", async () => {
    notes.length = 0;
    const { dir, out } = job();
    process.env.FAKE_STDERR = "ERROR: unable to download video data: HTTP Error 500";
    process.env.FAKE_EXIT = "1";
    await runJob(dir, deps);
    const result = readJson<JobResult>(path.join(dir, "result.json"))!;
    expect(result.outcome).toEqual({
      ok: false,
      error: { name: "Error", message: "ERROR: unable to download video data: HTTP Error 500" },
    });
    const said = describeVideoOutcome({ ...result, list: false, noun: "video", verb: "Download", folder: out });
    expect(said.title).toBe("Download Failed");
    expect(notes).toEqual([["The Downloader", `Download Failed · ${said.message}`]]);
  });
  it("does not say Downloaded for a list the site stopped", async () => {
    notes.length = 0;
    const { dir, out } = job({ list: true });
    const spec = readJson<VideoJobSpec>(path.join(dir, "job.json"))!;
    writeJsonAtomic(path.join(dir, "job.json"), { ...spec, options: { ...spec.options, playlist: true } });
    const files = [path.join(out, "001 - A (a).mp4"), path.join(out, "002 - B (b).mp4")];
    process.env.FAKE_STDOUT = files.map((file) => `THE-DOWNLOADER-FILEPATH:${file}`).join("\n");
    process.env.FAKE_STDERR = "ERROR: [youtube] c: HTTP Error 429: Too Many Requests";
    process.env.FAKE_HANG_MS = "30000";
    await runJob(dir, deps);
    const result = readJson<JobResult>(path.join(dir, "result.json"))!;
    expect(result.outcome.ok).toBe(true);
    expect(result.outcome.ok && result.outcome.value.blocked).toBe(true);
    expect(notes).toHaveLength(1);
    expect(notes[0][1]).not.toMatch(/Downloaded/);
    expect(notes[0]).toEqual([
      "The Downloader",
      "Site Stopped the Download · 2 videos saved. The site is refusing downloads for now (a rate limit or a bot check). Try again later: saved ones are skipped.",
    ]);
  }, 15000);
  it("says a list with nothing new is there already", async () => {
    notes.length = 0;
    const { dir } = job({ list: true });
    const spec = readJson<VideoJobSpec>(path.join(dir, "job.json"))!;
    writeJsonAtomic(path.join(dir, "job.json"), { ...spec, options: { ...spec.options, playlist: true } });
    process.env.FAKE_STDOUT = [
      "[download] A has already been recorded in the archive",
      "[download] B has already been recorded in the archive",
    ].join("\n");
    await runJob(dir, deps);
    expect(notes).toEqual([["The Downloader", "Already Downloaded · All 2 videos are in the folder already."]]);
  });
  it("stops on the stop file, removes the partial file and stays quiet", async () => {
    notes.length = 0;
    const { dir, out } = job();
    const stream = path.join(out, "Clip (a).f137.mp4");
    process.env.FAKE_TOUCH = JSON.stringify([`${stream}.part`]);
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    let running: JobState | undefined;
    // Stop once the tool is recorded, polling instead of guessing how long that takes (bounded, so a failure ends).
    const watch = (async () => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const state = readJson<JobState>(path.join(dir, "state.json"));
        if (state && state.children.length > 0 && state.cleanup.destinations.length > 0) {
          running = state;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      touch(path.join(dir, "stop"));
    })();
    await runJob(dir, deps);
    await watch;
    expect(running?.children).toHaveLength(1);
    expect(running?.children[0].startedAt).not.toBe("");
    expect(running?.cleanup.destinations).toEqual([stream]);
    expect(readJson<JobResult>(path.join(dir, "result.json"))!.outcome).toEqual({
      ok: false,
      error: { name: "AbortError", message: "aborted" },
    });
    expect(fs.existsSync(`${stream}.part`)).toBe(false);
    expect(notes).toEqual([]);
  }, 15000);
  it("stops when someone else declares the job over, and keeps their result", async () => {
    notes.length = 0;
    const { dir, out } = job();
    const stream = path.join(out, "Clip (a).f137.mp4");
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    const interrupted: JobResult = {
      schema: 1,
      runId: "run-1",
      finishedAt: 1,
      savedCount: 0,
      outcome: { ok: false, error: { name: "InterruptedError", message: "elsewhere" } },
      snapshot: {
        kind: "video",
        url: "https://e.com/v",
        folder: out,
        status: "running",
        stage: "prepare",
        streams: 1,
        streamIndex: 0,
        streamBytes: [],
        speedSamples: [],
        items: 0,
        itemSamples: [],
        startedAt: 1,
      },
    };
    let tool: JobState["children"][number] | undefined;
    const declare = (async () => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        tool = readJson<JobState>(path.join(dir, "state.json"))?.children[0];
        if (tool) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      writeJsonAtomic(path.join(dir, "result.json"), interrupted);
    })();
    const started = Date.now();
    await runJob(dir, deps);
    await declare;
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(tool).toBeDefined();
    expect(readJson<JobResult>(path.join(dir, "result.json"))).toEqual(interrupted);
    expect(() => process.kill(tool!.pid, 0)).toThrow();
    expect(notes).toEqual([]);
  }, 15000);
  it("does not notify while a command is watching", async () => {
    notes.length = 0;
    const { dir, out } = job();
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    touch(path.join(dir, "watching"));
    await runJob(dir, deps);
    expect(notes).toEqual([]);
  });
  it("does not notify while someone is viewing the job", async () => {
    notes.length = 0;
    const { dir, out } = job();
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    touch(path.join(dir, "viewing"));
    await runJob(dir, deps);
    expect(notes).toEqual([]);
  });
  it("does not notify when the job says not to", async () => {
    notes.length = 0;
    const { dir, out } = job({ notify: false });
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    await runJob(dir, deps);
    expect(notes).toEqual([]);
  });
  it("leaves a finished job alone", async () => {
    notes.length = 0;
    const { dir, out } = job();
    process.env.FAKE_STDOUT = `THE-DOWNLOADER-FILEPATH:${path.join(out, "Clip (a).mp4")}`;
    fs.writeFileSync(path.join(dir, "result.json"), "earlier");
    await runJob(dir, deps);
    expect(fs.readFileSync(path.join(dir, "result.json"), "utf8")).toBe("earlier");
    expect(fs.existsSync(path.join(dir, "state.json"))).toBe(false);
    expect(notes).toEqual([]);
  });
  it("rejects a folder without a job", async () => {
    await expect(runJob(fs.mkdtempSync(path.join(os.tmpdir(), "empty-")), deps)).rejects.toThrow();
  });
  it("rejects an order of a kind it does not know, and writes nothing", async () => {
    const { dir } = job();
    const spec = readJson<VideoJobSpec>(path.join(dir, "job.json"))!;
    writeJsonAtomic(path.join(dir, "job.json"), { ...spec, kind: "torrent" });
    await expect(runJob(dir, deps)).rejects.toThrow();
    expect(fs.existsSync(path.join(dir, "result.json"))).toBe(false);
    expect(fs.existsSync(path.join(dir, "state.json"))).toBe(false);
  });
  it("tries a failed start-time lookup again on the next heartbeat", async () => {
    const { dir, out } = job();
    const stream = path.join(out, "Clip (a).f137.mp4");
    process.env.FAKE_STDOUT = `[download] Destination: ${stream}`;
    process.env.FAKE_HANG_MS = "30000";
    // Every pid's first lookup fails, as a cold PowerShell start that runs out of time would.
    const asked = new Set<number>();
    const lookup = async (pid: number) => {
      if (!asked.has(pid)) {
        asked.add(pid);
        return undefined;
      }
      return `start-${pid}`;
    };
    let first: JobState | undefined;
    let later: JobState | undefined;
    const watch = (async () => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        const state = readJson<JobState>(path.join(dir, "state.json"));
        if (state && state.children.length > 0) first ??= state;
        if (state && state.worker.startedAt !== "" && state.children[0]?.startedAt) {
          later = state;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      touch(path.join(dir, "stop"));
    })();
    await runJob(dir, { ...deps, processStartTime: lookup });
    await watch;
    expect(first?.worker.startedAt).toBe("");
    expect(first?.children[0].startedAt).toBe("");
    expect(later?.worker).toEqual({ pid: process.pid, startedAt: `start-${process.pid}` });
    expect(later?.children[0].startedAt).toBe(`start-${later?.children[0].pid}`);
  }, 15000);
  it("listens for its own exit only while the run is in progress", async () => {
    const before = process.listenerCount("exit");
    const { dir, out } = job();
    process.env.FAKE_STDOUT = `[download] Destination: ${path.join(out, "Clip (a).f137.mp4")}`;
    process.env.FAKE_HANG_MS = "30000";
    let during = -1;
    const watch = (async () => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline) {
        if (readJson<JobState>(path.join(dir, "state.json"))?.children.length) {
          during = process.listenerCount("exit");
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      touch(path.join(dir, "stop"));
    })();
    await runJob(dir, deps);
    await watch;
    expect(during).toBe(before + 1);
    expect(process.listenerCount("exit")).toBe(before);
  }, 15000);
  it("ends the tools it was given", async () => {
    const tool = spawn(process.execPath, [FAKE], {
      detached: process.platform !== "win32",
      stdio: "ignore",
      env: { ...process.env, FAKE_HANG_MS: "30000" },
    });
    const exited = new Promise((resolve) => tool.once("exit", resolve));
    endTools([tool.pid!]);
    await exited;
    expect(tool.exitCode !== null || tool.signalCode !== null).toBe(true);
  }, 15000);
  it("ends its tool when the worker crashes", async () => {
    // The real worker entry, plus a timer that throws once the tool is recorded: an uncaught exception, as a bug in
    // the worker would raise. Nothing in the product code knows about it.
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "worker-crash-"));
    const entry = path.join(scratch, "entry.ts");
    fs.writeFileSync(
      entry,
      [
        `import fs from "node:fs";`,
        `import path from "node:path";`,
        `import ${JSON.stringify(path.resolve("src/worker/main.ts"))};`,
        `const timer = setInterval(() => {`,
        `  let state;`,
        `  try { state = JSON.parse(fs.readFileSync(path.join(process.argv[2], "state.json"), "utf8")); } catch { return; }`,
        `  if (!state.children.length) return;`,
        `  clearInterval(timer);`,
        `  throw new Error("crash");`,
        `}, 50);`,
      ].join("\n"),
    );
    const bundle = path.join(scratch, "worker.cjs");
    await buildWorker({ entry, outfile: bundle });
    const { dir, out } = job({ notify: false });
    const worker = spawn(process.execPath, [bundle, dir], {
      stdio: "ignore",
      env: {
        ...process.env,
        FAKE_STDOUT: `[download] Destination: ${path.join(out, "Clip (a).f137.mp4")}`,
        FAKE_HANG_MS: "30000",
      },
    });
    const code = await new Promise<number | null>((resolve) => worker.once("exit", resolve));
    expect(code).toBe(2);
    expect(fs.readFileSync(path.join(dir, "worker.log"), "utf8")).toMatch(/crash/);
    const tool = readJson<JobState>(path.join(dir, "state.json"))!.children[0];
    expect(tool).toBeDefined();
    // The tool gets SIGTERM as the worker exits; give it a moment to act on it.
    const deadline = Date.now() + 5000;
    let alive = true;
    while (alive && Date.now() < deadline) {
      try {
        process.kill(tool.pid, 0);
        await new Promise((resolve) => setTimeout(resolve, 50));
      } catch {
        alive = false;
      }
    }
    if (alive) process.kill(tool.pid, "SIGKILL");
    expect(alive).toBe(false);
  }, 20000);
});
