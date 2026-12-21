// tests/local-transcript-worker.test.ts
import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  JobResult,
  JobState,
  STOP_FILE,
  TranscriptJobSpec,
  createJobDir,
  jobsRoot,
  readJson,
  writeJsonAtomic,
} from "../src/lib/jobs/files";
import { LOCAL_TRANSCRIPT_FORMAT, LOCAL_TRANSCRIPT_NOTE, NO_SPEECH_MESSAGE } from "../src/lib/local-transcript";
import { SITE_BLOCK_MESSAGE } from "../src/lib/site-block";
import { downloadsCounted } from "../src/lib/job-outcome";
import { NoTranscriptError, extractTranscriptWith } from "../src/lib/transcript-core";
import { RunnerDeps } from "../src/worker/runners";
import { runJob } from "../src/worker/run-job";

const YTDLP = path.resolve("tests/fixtures/fake-local-ytdlp.mjs");
const FFMPEG = path.resolve("tests/fixtures/fake-local-ffmpeg.mjs");
const DESERTANT = path.resolve("tests/fixtures/fake-desertant.mjs");
// Not YouTube: no Deno is needed, and nothing is asked of any site (the tools are fakes).
const URL = "https://example.com/talk";

afterEach(() => {
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

/** A transcript job's folder, the folder it saves into and the log of every tool's arguments. */
function job(local: TranscriptJobSpec["local"] | null = { desertantPath: DESERTANT, maxSeconds: 4 * 3600 }) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "local-out-"));
  const dir = createJobDir(jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "local-job-"))), "run-1");
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "local-log-")), "args.jsonl");
  process.env.FAKE_LOG = log;
  const spec: TranscriptJobSpec = {
    schema: 1,
    runId: "run-1",
    key: "k",
    createdAt: Date.now(),
    init: { kind: "transcript", url: URL, folder, format: "Plain text" },
    notify: false,
    kind: "transcript",
    url: URL,
    folder,
    language: "en",
    tools: {
      ytdlPath: YTDLP,
      ffmpegPath: FFMPEG,
      denoPath: path.join(os.tmpdir(), "no-such-deno"),
      forceIpv4: false,
      idleMs: 10_000,
    },
    ...(local ? { local } : {}),
  };
  writeJsonAtomic(path.join(dir, "job.json"), spec);
  return { dir, folder, log, spec };
}

const run = (dir: string, runners: RunnerDeps = { localPlatform: true }) => runJob(dir, { runners });
const resultOf = (dir: string) => readJson<JobResult>(path.join(dir, "result.json"))!;
const stateOf = (dir: string) => readJson<JobState>(path.join(dir, "state.json"));
/** Every run's arguments, the tool first for ffmpeg and desertant. */
const runs = (log: string): string[][] =>
  fs.existsSync(log)
    ? fs
        .readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as string[])
    : [];
const audioRuns = (log: string) =>
  runs(log).filter((args) => args.includes("--format") && !["ffmpeg", "desertant"].includes(args[0]));
const toolRuns = (log: string, tool: string) => runs(log).filter((args) => args[0] === tool);
/** No audio, part or converted file anywhere in the job folder. */
const leftovers = (dir: string): string[] =>
  fs
    .readdirSync(dir, { recursive: true })
    .map(String)
    .filter((name) => /audio\.|speech\.m4a|info\.json|local-transcript/.test(name));

async function until(test: () => boolean, ms = 10_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (test()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("timed out");
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("a transcript job that may transcribe on this Mac", () => {
  it("transcribes a video without any captions from its audio, and leaves nothing in the job folder", async () => {
    const { dir, folder, log, spec } = job();
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: true, value: { title: "AB Talk", local: true } });
    const { filePath } = (result.outcome as { value: { filePath: string } }).value;
    expect(path.dirname(filePath)).toBe(folder);
    expect(fs.readFileSync(filePath, "utf8")).toBe(
      `${LOCAL_TRANSCRIPT_NOTE}\n\nHello from the talk.\nThis is the second sentence.\n`,
    );
    expect(fs.readdirSync(folder)).toEqual([path.basename(filePath)]);
    expect(result.snapshot.format).toBe(LOCAL_TRANSCRIPT_FORMAT);
    expect(downloadsCounted(spec, result)).toBe(1);
    // One audio download, into the job folder; ffmpeg made the .m4a; desertant read it.
    expect(audioRuns(log)).toHaveLength(1);
    const audio = audioRuns(log)[0];
    expect(audio[audio.indexOf("-o") + 1]).toBe(path.join(dir, "local-transcript", "audio.%(ext)s"));
    // The details the caption path read, handed over: the audio run reads no page, and never the config file.
    expect(audio.slice(-2)).toEqual(["--load-info-json", path.join(dir, "local-transcript", "info.json")]);
    expect(audio).not.toContain(URL);
    expect(audio[0]).toBe("--ignore-config");
    const [ffmpeg] = toolRuns(log, "ffmpeg");
    expect(ffmpeg.at(-1)).toBe(path.join(dir, "local-transcript", "speech.m4a"));
    // The model's state is asked before anything is asked of the site.
    expect(toolRuns(log, "desertant").map((args) => args.slice(1))).toEqual([
      ["info", "voz", "--json"],
      ["voz", "--quiet", "--format", "txt", path.join(dir, "local-transcript", "speech.m4a")],
    ]);
    const order = runs(log).map((args) =>
      args[0] === "desertant" ? args[1] : args.includes("--format-sort") ? "audio" : "-",
    );
    expect(order.indexOf("info")).toBeLessThan(order.indexOf("audio"));
    expect(leftovers(dir)).toEqual([]);
    expect(stateOf(dir)!.cleanup.extras).toEqual([]);
    expect(stateOf(dir)!.children).toEqual([]);
  });

  it("gives captions when they are there after all, with no audio download and nothing counted", async () => {
    const { dir, log, spec } = job();
    process.env.FAKE_CAPTIONS = "1";
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: true, value: { title: "AB Talk" } });
    expect((result.outcome as { value: { local?: true } }).value.local).toBeUndefined();
    expect(audioRuns(log)).toEqual([]);
    expect(toolRuns(log, "desertant")).toEqual([]);
    expect(result.snapshot.format).toBe("Plain text");
    expect(result.snapshot.detail).toBe("Reading the captions");
    expect(downloadsCounted(spec, result)).toBe(0);
  });

  it("keeps today's message for captions in another language", async () => {
    const { dir, log } = job();
    process.env.FAKE_INFO = JSON.stringify({ id: "abc", title: "Talk", duration: 60, subtitles: { de: [{}] } });
    await run(dir);
    expect(resultOf(dir).outcome).toMatchObject({
      ok: false,
      error: { name: "NoTranscriptError", reason: "language" },
    });
    expect(audioRuns(log)).toEqual([]);
  });

  it("never answers a failed caption download with an audio download", async () => {
    const { dir, log } = job();
    process.env.FAKE_SUB_STDERR =
      "WARNING: Unable to download video subtitles for 'en': HTTP Error 429: Too Many Requests";
    await run(dir);
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "NoTranscriptError", reason: "failed" } });
    expect(audioRuns(log)).toEqual([]);
  });

  it("does nothing more without the order's word, or on another platform", async () => {
    for (const [local, deps] of [
      [null, { localPlatform: true }],
      [undefined, { localPlatform: false }],
    ] as const) {
      const { dir, log } = local === null ? job(null) : job();
      await run(dir, deps);
      expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "NoTranscriptError", reason: "none" } });
      // A caption transcript's view is as it always was.
      if (local === null) expect(resultOf(dir).snapshot.detail).toBeUndefined();
      expect(audioRuns(log)).toEqual([]);
      expect(toolRuns(log, "desertant")).toEqual([]);
    }
  });

  it("refuses a video over the cap, or of unknown length while a cap is set, before the audio is asked for", async () => {
    for (const duration of [5 * 3600, null]) {
      const { dir, log } = job();
      process.env.FAKE_INFO = JSON.stringify({ id: "abc", title: "Talk", duration });
      await run(dir);
      const { outcome } = resultOf(dir);
      expect(outcome).toMatchObject({ ok: false, error: { name: "LocalTranscriptError", step: "cap" } });
      expect((outcome as { error: { message: string } }).error.message).toContain(
        "Transcript: Longest Video Transcribed Locally",
      );
      expect(audioRuns(log)).toEqual([]);
    }
  });

  it("takes a video of unknown length with No Limit", async () => {
    const { dir } = job({ desertantPath: DESERTANT });
    process.env.FAKE_INFO = JSON.stringify({ id: "abc", title: "Talk" });
    await run(dir);
    expect(resultOf(dir).outcome).toMatchObject({ ok: true, value: { local: true } });
  });

  it("says when no speech was found", async () => {
    const { dir, folder } = job();
    process.env.FAKE_DA_MODE = "silence";
    await run(dir);
    expect(resultOf(dir).outcome).toEqual({
      ok: false,
      error: { name: "LocalTranscriptError", message: NO_SPEECH_MESSAGE, step: "speech" },
    });
    expect(fs.readdirSync(folder)).toEqual([]);
    expect(leftovers(dir)).toEqual([]);
  });

  it("says the tool is gone before the audio is asked for", async () => {
    const { dir, log } = job({ desertantPath: path.join(os.tmpdir(), "no-such-desertant"), maxSeconds: 3600 });
    await run(dir);
    const { outcome } = resultOf(dir);
    expect(outcome).toMatchObject({ ok: false, error: { name: "LocalTranscriptError", step: "tool" } });
    expect((outcome as { error: { message: string } }).error.message).toContain(
      "brew install desert-ant-labs/tap/desertant",
    );
    expect(audioRuns(log)).toEqual([]);
  });

  it("words the tool's own failure without paths", async () => {
    const { dir } = job();
    process.env.FAKE_DA_MODE = "fail";
    await run(dir);
    expect(resultOf(dir).outcome).toEqual({
      ok: false,
      error: {
        name: "LocalTranscriptError",
        message: "desertant couldn't transcribe the audio: the model could not read the audio",
        step: "transcribe",
      },
    });
  });

  it("ends the tool at its time limit", async () => {
    const { dir } = job();
    process.env.FAKE_DA_HANG_MS = "5000";
    await run(dir, { localPlatform: true, transcribeLimitMs: 300 });
    expect(resultOf(dir).outcome).toMatchObject({
      ok: false,
      error: { name: "LocalTranscriptError", step: "transcribe" },
    });
    expect(leftovers(dir)).toEqual([]);
  });

  it("words an audio download the site refused as a block, and holds nothing back in the folder", async () => {
    const { dir, spec } = job();
    process.env.FAKE_AUDIO_EXIT = "1";
    process.env.FAKE_AUDIO_STDERR = "ERROR: [generic] abc: HTTP Error 429: Too Many Requests";
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toEqual({
      ok: false,
      error: { name: "LocalTranscriptError", message: SITE_BLOCK_MESSAGE, step: "audio" },
    });
    expect(leftovers(dir)).toEqual([]);
    // Some of the audio had arrived: it counts, as the site sent it.
    expect(downloadsCounted(spec, result)).toBe(1);
  });

  for (const [step, env] of [
    ["the audio download", { FAKE_AUDIO_HANG_MS: "20000" }],
    ["the conversion", { FAKE_FF_HANG_MS: "20000" }],
    ["the transcription", { FAKE_DA_HANG_MS: "20000" }],
  ] as const) {
    it(`stops during ${step}, ending the tool and leaving nothing`, async () => {
      const { dir, folder } = job();
      Object.assign(process.env, env);
      const running = run(dir);
      const tool = step === "the audio download" ? "yt-dlp" : step === "the conversion" ? "ffmpeg" : "desertant";
      // The tool runs once the job says what it is doing for that step.
      const detail = { "yt-dlp": /downloading the audio/, ffmpeg: /Preparing/, desertant: /Transcribing/ }[tool];
      await until(() => {
        const state = stateOf(dir);
        return !!state && detail.test(state.snapshot.detail ?? "") && state.children.length > 0;
      });
      const pid = stateOf(dir)!.children.at(-1)!.pid;
      expect(alive(pid)).toBe(true);
      fs.writeFileSync(path.join(dir, STOP_FILE), "cancel");
      await running;
      expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
      expect(alive(pid)).toBe(false);
      expect(leftovers(dir)).toEqual([]);
      expect(fs.readdirSync(folder)).toEqual([]);
    }, 20_000);
  }

  it("hands the audio run the caption path's details as an info file, and reads the link when they are not whole", async () => {
    const { dir, log } = job();
    const seen = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "local-info-")), "info.json");
    process.env.FAKE_INFO_SEEN = seen;
    await run(dir);
    expect(JSON.parse(fs.readFileSync(seen, "utf8"))).toMatchObject({ id: "abc", extractor: "generic", duration: 60 });
    expect(leftovers(dir)).toEqual([]);

    const partial = job();
    process.env.FAKE_INFO = JSON.stringify({ id: "abc", title: "Talk", duration: 60 });
    await run(partial.dir);
    const [audio] = audioRuns(partial.log);
    expect(audio).not.toContain("--load-info-json");
    expect(audio.at(-1)).toBe(URL);
    expect(runs(log).length).toBeGreaterThan(0);
  });

  it("ignores yt-dlp's configuration file in the audio run whatever the preference says", async () => {
    const { dir, log, spec } = job();
    writeJsonAtomic(path.join(dir, "job.json"), { ...spec, tools: { ...spec.tools, useConfig: true } });
    await run(dir);
    // The caption path reads the details as the preference says; the audio run never takes the file.
    const [details] = runs(log);
    expect(details).not.toContain("--ignore-config");
    expect(audioRuns(log)[0][0]).toBe("--ignore-config");
  });

  it("falls back for a past stream whose only subtitle track is its live-chat replay", async () => {
    const { dir, log } = job();
    process.env.FAKE_INFO = JSON.stringify({
      id: "abc",
      title: "Stream",
      extractor: "generic",
      duration: 60,
      live_status: "was_live",
      subtitles: { live_chat: [{}] },
      formats: [{ format_id: "251", vcodec: "none", acodec: "opus", ext: "webm" }],
    });
    await run(dir);
    expect(resultOf(dir).outcome).toMatchObject({ ok: true, value: { local: true } });
    expect(audioRuns(log)).toHaveLength(1);
  });

  it("still keeps real captions in another language, a live chat beside them or not", async () => {
    const { dir, log } = job();
    process.env.FAKE_INFO = JSON.stringify({
      id: "abc",
      title: "Stream",
      duration: 60,
      subtitles: { live_chat: [{}], de: [{}] },
    });
    await run(dir);
    expect(resultOf(dir).outcome).toMatchObject({
      ok: false,
      error: { name: "NoTranscriptError", reason: "language" },
    });
    expect(audioRuns(log)).toEqual([]);
  });

  it("downloads a missing speech model before anything is asked of the site", async () => {
    const { dir, log, spec } = job();
    process.env.FAKE_DA_MODEL = "missing";
    await run(dir);
    const result = resultOf(dir);
    expect(result.outcome).toMatchObject({ ok: true, value: { local: true } });
    const order = runs(log).map((args) =>
      args[0] === "desertant"
        ? args[1]
        : args[0] === "ffmpeg"
          ? "ffmpeg"
          : args.includes("--format-sort")
            ? "audio"
            : "details",
    );
    expect(order).toEqual(["details", "details", "info", "pull", "audio", "ffmpeg", "voz"]);
    expect(toolRuns(log, "desertant").find((args) => args[1] === "pull")).toEqual([
      "desertant",
      "pull",
      "voz",
      "--no-color",
    ]);
    expect(downloadsCounted(spec, result)).toBe(1);
  });

  it("ends before any audio request when the model's download fails or is stopped, counting nothing", async () => {
    const failed = job();
    process.env.FAKE_DA_MODEL = "missing";
    process.env.FAKE_DA_PULL = "fail";
    await run(failed.dir);
    const result = resultOf(failed.dir);
    expect(result.outcome).toMatchObject({ ok: false, error: { name: "LocalTranscriptError", step: "model" } });
    const { message } = (result.outcome as { error: { message: string } }).error;
    expect(message).toBe(
      "desertant couldn't download its speech model: couldn't reach the model server at https://example.invalid/voz. Nothing was downloaded from the site.",
    );
    expect(audioRuns(failed.log)).toEqual([]);
    expect(downloadsCounted(failed.spec, result)).toBe(0);

    const stopped = job();
    process.env.FAKE_DA_PULL = "hang";
    const running = run(stopped.dir);
    await until(() => /speech model first/.test(stateOf(stopped.dir)?.snapshot.detail ?? ""));
    await until(() => (stateOf(stopped.dir)?.children.length ?? 0) >= 2);
    fs.writeFileSync(path.join(stopped.dir, STOP_FILE), "cancel");
    await running;
    expect(resultOf(stopped.dir).outcome).toMatchObject({ ok: false, error: { name: "AbortError" } });
    expect(audioRuns(stopped.log)).toEqual([]);
    expect(downloadsCounted(stopped.spec, resultOf(stopped.dir))).toBe(0);
  }, 20_000);

  it("ends a model download that runs past its time limit, before the audio", async () => {
    const { dir, log } = job();
    process.env.FAKE_DA_MODEL = "missing";
    process.env.FAKE_DA_PULL = "hang";
    await run(dir, { localPlatform: true, pullLimitMs: 300 });
    expect(resultOf(dir).outcome).toMatchObject({ ok: false, error: { name: "LocalTranscriptError", step: "model" } });
    expect(audioRuns(log)).toEqual([]);
  }, 20_000);

  it("names the audio's files for a settle to remove should the worker die", async () => {
    const { dir } = job();
    process.env.FAKE_AUDIO_HANG_MS = "20000";
    const running = run(dir);
    await until(() => (stateOf(dir)?.cleanup.destinations.length ?? 0) > 0);
    const { cleanup } = stateOf(dir)!;
    const audio = path.join(dir, "local-transcript", "audio.webm");
    expect(cleanup.destinations).toEqual([audio]);
    expect(cleanup.extras).toEqual([
      audio,
      path.join(dir, "local-transcript", "speech.m4a"),
      path.join(dir, "local-transcript", "info.json"),
    ]);
    fs.writeFileSync(path.join(dir, STOP_FILE), "cancel");
    await running;
  }, 20_000);
});

describe("Chat About Link and the AI tools", () => {
  it("get today's caption transcript path: a video without captions is an answer, and no audio is asked for", async () => {
    // extractTranscriptWith is what src/transcript.ts, Chat About Link and the AI tools call; it has no fallback.
    const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "local-log-")), "args.jsonl");
    process.env.FAKE_LOG = log;
    const scratchRoot = fs.mkdtempSync(path.join(os.tmpdir(), "local-scratch-"));
    const tools = {
      ytdlPath: YTDLP,
      ffmpegPath: FFMPEG,
      denoPath: path.join(os.tmpdir(), "no-such-deno"),
      forceIpv4: false,
      idleMs: 10_000,
      scratchRoot,
    };
    const error = await extractTranscriptWith(tools, URL, "auto").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NoTranscriptError);
    expect((error as NoTranscriptError).reason).toBe("none");
    expect(audioRuns(log)).toEqual([]);
    expect(runs(log).map((args) => args.includes("--dump-json") || args.includes("--write-sub"))).toEqual([true, true]);
  });
});
