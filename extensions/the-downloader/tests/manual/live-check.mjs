// A terminal check of live recording against a real stream, with the real yt-dlp, ffmpeg and the built worker
// (assets/download-worker.cjs). It is not part of the test suite: it touches the network, so it is run by hand, one
// scenario at a time, and sparingly (YouTube rate-limits).
//
//   node tests/manual/live-check.mjs <node|bun> <save|kill|cap|discard|audio> [--keep]
//
// The runtime is the one the worker runs under (the command's `process.execPath` in Raycast). The check starts the job
// with the client's own `startJob` and stops it with `stopJob`, builds the job the way the Download form does
// (`recordingParts`, `videoJob`), and settles a dead worker with `settleFinishedJobs`, so it exercises the code a
// command runs, not a copy of it. Everything goes into a fresh folder under the system temp dir, removed at the end
// (unless --keep), together with any process still running from it.
//
//   save     record from now, Stop and Save after ~30 s
//   kill     record from now, SIGKILL the worker after ~30 s, then settle as a command would
//   cap      record from the start with a 60 s length limit
//   discard  record from now, Discard Recording after ~20 s
//   audio    record audio from now (MP3, the form's default), Stop and Save after ~20 s

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const URL = "https://www.youtube.com/@NASA/live";
// The lowest quality the stream has: the 144p video with an audio stream, or whatever is smallest.
const VIDEO_FORMAT = "bv*[height<=144]+ba/b[height<=144]/worst#mp4";
const RESULT_TIMEOUT_MS = 180_000;

const [runtime, scenario] = process.argv.slice(2);
const keep = process.argv.includes("--keep");
const SCENARIOS = ["save", "kill", "cap", "discard", "audio"];
if (!["node", "bun"].includes(runtime) || !SCENARIOS.includes(scenario)) {
  console.error(`usage: node tests/manual/live-check.mjs <node|bun> <${SCENARIOS.join("|")}> [--keep]`);
  process.exit(2);
}

const which = (tool) => execFileSync("which", [tool], { encoding: "utf8" }).trim();
const tools = { ytdlp: which("yt-dlp"), ffmpeg: which("ffmpeg"), ffprobe: which("ffprobe"), deno: which("deno") };
const execPath = which(runtime);

const t0 = Date.now();
const stamp = () => `t+${((Date.now() - t0) / 1000).toFixed(1)}s`;
const say = (...parts) => console.log(stamp(), ...parts);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** The client, settle and form modules, bundled with @raycast/api replaced by the test stub (as vitest does). */
async function loadModules(scratch) {
  const outfile = path.join(scratch, "modules.mjs");
  await esbuild.build({
    absWorkingDir: ROOT,
    stdin: {
      contents: [
        `export { startJob, stopJob, readJob, jobLiveness, watchJob } from "./src/lib/jobs/client.ts";`,
        `export { settleFinishedJobs } from "./src/lib/jobs/settle.ts";`,
        `export { videoJob } from "./src/lib/jobs/video-job.ts";`,
        `export { recordingParts } from "./src/lib/live-form.ts";`,
        `export { describeJobOutcome } from "./src/lib/job-outcome.ts";`,
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    outfile,
    alias: { "@raycast/api": path.join(ROOT, "tests/stubs/raycast-api.ts") },
    // execa and friends are CommonJS-free ESM, but some dependencies call require(); give the bundle one.
    banner: { js: `import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);` },
    logLevel: "silent",
  });
  return import(pathToFileURL(outfile).href);
}

function listing(folder) {
  try {
    return fs
      .readdirSync(folder)
      .sort()
      .map((name) => {
        const stat = fs.statSync(path.join(folder, name), { throwIfNoEntry: false });
        return stat?.isFile() ? `${name} (${stat.size} B)` : `${name}/`;
      });
  } catch {
    return ["(missing)"];
  }
}

function probe(file) {
  const run = spawnSync(
    tools.ffprobe,
    [
      ...["-v", "error", "-show_entries", "format=format_name,duration:stream=codec_type,codec_name"],
      ...["-of", "json", file],
    ],
    { encoding: "utf8" },
  );
  if (run.status !== 0) return `ffprobe failed: ${run.stderr.trim()}`;
  const info = JSON.parse(run.stdout);
  const streams = (info.streams ?? []).map((s) => `${s.codec_type}:${s.codec_name}`).join(", ");
  return `format=${info.format?.format_name} duration=${Number(info.format?.duration).toFixed(2)}s streams=[${streams}]`;
}

function ours(root) {
  const run = spawnSync("pgrep", ["-fl", root], { encoding: "utf8" });
  return run.stdout.trim().split("\n").filter(Boolean);
}

function toolsRunning() {
  const run = spawnSync("pgrep", ["-fl", "yt-dlp|ffmpeg"], { encoding: "utf8" });
  return run.stdout.trim().split("\n").filter(Boolean);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), `td-live-${scenario}-${runtime}-`));
const jobsRoot = path.join(scratch, "jobs");
const out = path.join(scratch, "out");
fs.mkdirSync(jobsRoot);
fs.mkdirSync(out);
const env = { jobsRoot, workerPath: path.join(ROOT, "assets/download-worker.cjs"), execPath };

const m = await loadModules(scratch);
console.log(`scenario=${scenario} runtime=${runtime} (${execPath}) scratch=${scratch}`);
console.log(`tools: ${JSON.stringify(tools)}`);

const audio = scenario === "audio";
const parts = m.recordingParts({
  url: URL,
  folder: out,
  status: "live",
  audio,
  container: "mp4",
  audioFormat: "mp3",
  fromStart: scenario === "cap",
  // The Live: Maximum Recording Length preference in seconds; the cap scenario asks for one minute, the others for
  // the default 4 hours, which they never reach.
  maxSeconds: scenario === "cap" ? 60 : 4 * 3600,
  ffmpegPath: tools.ffmpeg,
  title: "NASA live (terminal check)",
  startedAt: new Date(),
});
const format = audio ? "bestaudio#mp3" : VIDEO_FORMAT;
const job = {
  ...m.videoJob({
    init: {
      kind: audio ? "audio" : "video",
      url: URL,
      folder: out,
      format: audio ? "MP3" : "144p · MP4",
      live: { phase: parts.phase },
    },
    binaryPath: tools.ytdlp,
    options: {
      url: URL,
      format,
      outputTemplate: parts.outputTemplate,
      ffmpegPath: tools.ffmpeg,
      denoPath: tools.deno,
      idleMs: 120_000,
      live: parts.live,
    },
    live: parts.spec,
    list: false,
    noun: audio ? "file" : "video",
    verb: "Download",
    rateCheck: { allowed: true, session: "guest" },
    count: 1,
  }),
  // No macOS notification from a check.
  notify: false,
};
console.log(`format=${format} live=${JSON.stringify(parts.live)} target=${JSON.stringify(parts.spec.finish.target)}`);

const { dir } = await m.startJob(env, job);
say(`started job ${path.basename(dir)}`);

// What the job does, as its folder and the processes say, twice a second.
let lastPhase;
let lastOut = "";
const pids = { worker: undefined, ytdlp: undefined, ffmpeg: new Set() };
const aliveSeen = new Map();
let lastSeconds;
const observe = () => {
  const state = m.readJob(dir)?.state;
  if (state) {
    pids.worker ??= state.worker.pid;
    if (!pids.ytdlp && state.children[0]) pids.ytdlp = state.children[0].pid;
    const phase = state.live?.phase;
    if (phase !== lastPhase) {
      say(`phase ${lastPhase ?? "-"} -> ${phase} leftovers=${JSON.stringify(state.live?.leftovers ?? [])}`);
      lastPhase = phase;
    }
    lastSeconds = state.snapshot.live?.seconds ?? lastSeconds;
  }
  if (pids.ytdlp && alive(pids.ytdlp)) {
    const kids = spawnSync("pgrep", ["-P", String(pids.ytdlp)], { encoding: "utf8" }).stdout.trim();
    for (const pid of kids.split("\n").filter(Boolean)) {
      if (pids.ffmpeg.has(Number(pid))) continue;
      pids.ffmpeg.add(Number(pid));
      // Which process group each is in: a stop that signals yt-dlp's group reaches ffmpeg only if it is in it.
      const ps = spawnSync("ps", ["-o", "pid=,ppid=,pgid=,comm=", "-p", `${pids.worker},${pids.ytdlp},${pid}`], {
        encoding: "utf8",
      });
      say(`process groups (pid ppid pgid):\n${ps.stdout.trimEnd()}`);
    }
  }
  for (const [name, pid] of [
    ["worker", pids.worker],
    ["yt-dlp", pids.ytdlp],
    ...[...pids.ffmpeg].map((pid) => ["ffmpeg", pid]),
  ]) {
    if (!pid) continue;
    const now = alive(pid);
    if (aliveSeen.get(pid) !== now) {
      if (aliveSeen.has(pid) || now) say(`${name} ${pid} ${now ? "running" : "gone"}`);
      aliveSeen.set(pid, now);
    }
  }
  const files = listing(out).join(", ");
  if (files !== lastOut) {
    say(`download folder: ${files || "(empty)"}`);
    lastOut = files;
  }
};
const watcher = setInterval(observe, 500);

const within = (promise, ms, what) =>
  Promise.race([promise, sleep(ms).then(() => Promise.reject(new Error(`no ${what} within ${ms / 1000} s`)))]);

let result;
let settledWording;
try {
  if (scenario === "save" || scenario === "audio" || scenario === "discard") {
    await sleep(scenario === "save" ? 30_000 : 20_000);
    observe();
    const mode = scenario === "discard" ? "cancel" : "finish";
    say(`stopJob mode=${mode} (recorded so far: ${lastSeconds ?? "?"} s)`);
    const stoppedAt = Date.now();
    result = await within(m.stopJob(dir, { mode }), RESULT_TIMEOUT_MS, "result");
    say(`stopJob resolved after ${((Date.now() - stoppedAt) / 1000).toFixed(1)} s`);
  } else if (scenario === "cap") {
    // The length limit ends it by itself; a Stop and Save at 45 s keeps the check within its ration if it doesn't.
    const watched = m.watchJob(dir, { pollMs: 500 });
    const capped = await Promise.race([watched.then(() => true), sleep(45_000).then(() => false)]);
    if (!capped) {
      say("FAIL: not ended by the cap within 45 s; Stop and Save");
      result = await within(m.stopJob(dir, { mode: "finish" }), RESULT_TIMEOUT_MS, "result");
    } else {
      result = await watched;
    }
  } else if (scenario === "kill") {
    await sleep(30_000);
    observe();
    say(`SIGKILL worker ${pids.worker} (recorded so far: ${lastSeconds ?? "?"} s)`);
    process.kill(pids.worker, "SIGKILL");
    // Its tools are in their own process groups; nothing ends them until a command notices the worker is dead.
    for (;;) {
      await sleep(1000);
      const current = m.readJob(dir);
      if ((await m.jobLiveness(current)) === "dead") break;
    }
    say(`job reads as dead; yt-dlp alive=${alive(pids.ytdlp)} ffmpeg alive=${[...pids.ffmpeg].map(alive)}`);
    const first = await m.settleFinishedJobs(env);
    say(
      `settleFinishedJobs (1st) settled ${first.length}; recovery marks: ${listing(dir).filter((f) => f.startsWith("recovering."))}`,
    );
    await sleep(1000);
    say(`after settle: yt-dlp alive=${alive(pids.ytdlp)} ffmpeg alive=${[...pids.ffmpeg].map(alive)}`);
    result = await within(m.watchJob(dir, { pollMs: 500 }), RESULT_TIMEOUT_MS, "result");
    const second = await m.settleFinishedJobs(env);
    settledWording = second[0]?.outcome;
    say(`settleFinishedJobs (2nd) settled ${second.length}`);
  }
} catch (error) {
  say(`check error: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  observe();
  clearInterval(watcher);
}

console.log("\n=== result ===");
if (result) {
  const { snapshot, ...rest } = result;
  console.log(JSON.stringify(rest, null, 2));
  console.log(`snapshot: status=${snapshot.status} stage=${snapshot.stage} live=${JSON.stringify(snapshot.live)}`);
  const spec = m.readJob(dir)?.spec;
  if (spec) console.log(`wording: ${JSON.stringify(settledWording ?? m.describeJobOutcome(spec, result))}`);
  const file = result.outcome.ok ? result.outcome.value.filePath : undefined;
  if (file) {
    console.log(`file: ${path.basename(file)}`);
    console.log(`ffprobe: ${probe(file)}`);
  }
} else {
  console.log("(none)");
}
console.log("\n=== download folder ===");
console.log(listing(out).join("\n") || "(empty)");
console.log("\n=== job folder ===");
console.log(listing(dir).join("\n") || "(empty)");
console.log("\n=== worker.log ===");
try {
  console.log(fs.readFileSync(path.join(dir, "worker.log"), "utf8").trim() || "(empty)");
} catch {
  console.log("(none)");
}
console.log("\n=== processes ===");
await sleep(1000);
const left = ours(scratch);
console.log(`started by this check and still running: ${left.length ? `\n${left.join("\n")}` : "none"}`);
console.log(`pgrep -fl "yt-dlp|ffmpeg": ${toolsRunning().join("\n") || "none"}`);
if (left.length) {
  spawnSync("pkill", ["-KILL", "-f", scratch]);
  console.log("ended them (SIGKILL, matched by the scratch folder)");
}
if (!keep) {
  fs.rmSync(scratch, { recursive: true, force: true });
  console.log(`removed ${scratch}`);
}
process.exit(0);
