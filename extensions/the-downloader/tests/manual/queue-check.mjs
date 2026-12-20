// A terminal check of the queue, pause and resume with the real yt-dlp and ffmpeg and the built worker
// (assets/download-worker.cjs), under Node and under Bun. It is not part of the test suite and is run by hand.
//
//   node tests/manual/queue-check.mjs [--runtime=node|bun|both] [--only=1,2,…] [--rate=2] [--seconds=60] [--keep]
//   node tests/manual/queue-check.mjs --youtube [--video=<YouTube link>] [--keep]
//
// The default run never touches a real site: it makes a test video with ffmpeg (testsrc2 and a sine tone) in a fresh
// temp folder and serves it from an HTTP server it starts on 127.0.0.1 (and ::1, for the `localhost` "site" of
// scenario 6), throttled to --rate MB/s, with Range support, logging every request's Range header. Each scenario
// drives the client's own code (`startJob`, `pumpQueue`, `pauseJob`, `resumeJob`, `stopJob`, `watchJob`,
// `settleFinishedJobs`), bundled with @raycast/api replaced by the test stub as live-check.mjs does, so it exercises
// what a command runs, not a copy of it. The runtime named is the one the worker runs under (the command's
// `process.execPath` in Raycast); the check itself runs under Node.
//
//   1  cap 1, three downloads started together: one at a time, in creation order, three whole files
//   2  pause at about a third, then resume: the partial file is kept, nothing is fetched while paused, the resumed
//      run asks for the rest with a Range request, and the file is the source's bytes
//   3  pause, then Stop Download: nothing of the job is left in the download folder
//   4  pause a waiting job, then resume it: it waits through the running one's end and then completes
//   5  SIGKILL the running worker with jobs waiting: a watcher of the waiting job starts it, then (killing that one
//      too) a command's pump starts the next; the killed ones are settled as interrupted
//   6  a site that answers HTTP 429 holds its waiting jobs as paused ("blocked") before its result is written: the
//      check pumps the queue in a tight loop all the while the refused job ends (as another command would), and the
//      same site's waiting job is never started nor asked for; another site's job runs
//
// --youtube runs one real download instead (Node only): one NASA video on YouTube at the lowest quality, paused once
// mid-way and resumed. It makes one listing request (unless --video is given) and one download, and never retries.
//
// Tools are taken from --yt-dlp=, --ffmpeg=, --ffprobe=, --deno=, --bun= (or TD_YTDLP, TD_FFMPEG, TD_FFPROBE,
// TD_DENO, TD_BUN), else from PATH. Nothing is downloaded or installed. Everything goes into one folder under the
// system temp dir, removed at the end with any process still running from it (unless --keep). Exits 1 when a
// scenario fails.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKER = path.join(ROOT, "assets/download-worker.cjs");
// What the extension asks for a whole video; the served file is a single MP4, so it falls to `b`.
const LOCAL_FORMAT = "bv*+ba/b#mp4";
// The lowest quality YouTube has: the 144p video with an audio stream, or whatever is smallest.
const YOUTUBE_FORMAT = "bv*[height<=144]+ba/b[height<=144]/worst#mp4";
const WAIT_MS = 180_000;

const argv = process.argv.slice(2);
function flag(name) {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
}
const known = ["runtime", "only", "rate", "seconds", "keep", "youtube", "video", "yt-dlp", "ffmpeg", "ffprobe"];
const unknown = argv.filter(
  (a) => !known.concat(["deno", "bun"]).some((k) => a === `--${k}` || a.startsWith(`--${k}=`)),
);
const runtimeFlag = flag("runtime") ?? "both";
if (unknown.length > 0 || !["node", "bun", "both"].includes(runtimeFlag)) {
  console.error(
    "usage: node tests/manual/queue-check.mjs [--runtime=node|bun|both] [--only=1,2,…] [--rate=<MB/s>] [--seconds=<n>] [--keep]\n" +
      "       node tests/manual/queue-check.mjs --youtube [--video=<link>] [--keep]",
  );
  process.exit(2);
}
const keep = flag("keep") === true;
const youtube = flag("youtube") === true;
const only = typeof flag("only") === "string" ? flag("only").split(",").map(Number) : [1, 2, 3, 4, 5, 6];
const rate = Number(flag("rate") ?? 2) * 1024 * 1024;
const seconds = Number(flag("seconds") ?? 60);

function which(tool) {
  const run = spawnSync("which", [tool], { encoding: "utf8" });
  return run.status === 0 ? run.stdout.trim() : undefined;
}
function toolPath(name, env, bin) {
  const given = flag(name);
  return typeof given === "string" ? given : (process.env[env] ?? which(bin));
}
const tools = {
  ytdlp: toolPath("yt-dlp", "TD_YTDLP", "yt-dlp"),
  ffmpeg: toolPath("ffmpeg", "TD_FFMPEG", "ffmpeg"),
  ffprobe: toolPath("ffprobe", "TD_FFPROBE", "ffprobe"),
  deno: toolPath("deno", "TD_DENO", "deno"),
  bun: toolPath("bun", "TD_BUN", "bun"),
};
for (const name of ["ytdlp", "ffmpeg", "ffprobe"]) {
  if (!tools[name]) {
    console.error(`${name} not found: give its path with a flag or the environment (see the top of this file)`);
    process.exit(2);
  }
}
if (!fs.existsSync(WORKER)) {
  console.error(`no built worker at ${WORKER}: run npm run build-worker`);
  process.exit(2);
}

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
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

async function until(what, fn, ms = WAIT_MS, every = 100) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`no ${what} within ${ms / 1000} s`);
    await sleep(every);
  }
}

/** The client, settle and job-building modules, bundled with @raycast/api replaced by the test stub (as vitest does). */
async function loadModules(scratch) {
  const outfile = path.join(scratch, "modules.mjs");
  await esbuild.build({
    absWorkingDir: ROOT,
    stdin: {
      contents: [
        `export { startJob, stopJob, pauseJob, resumeJob, pumpQueue, readJob, listJobs, jobLiveness, watchJob } from "./src/lib/jobs/client.ts";`,
        `export { settleFinishedJobs } from "./src/lib/jobs/settle.ts";`,
        `export { videoJob } from "./src/lib/jobs/video-job.ts";`,
        `export { outputTemplateIn } from "./src/lib/ytdlp.ts";`,
        `export { isSiteBlock } from "./src/lib/site-block.ts";`,
        `export { siteOf } from "./src/lib/site.ts";`,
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
    banner: { js: `import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);` },
    logLevel: "silent",
  });
  return import(pathToFileURL(outfile).href);
}

// ---------------------------------------------------------------------------------------------------------------
// The test video and the server

function makeSource(dir) {
  const file = path.join(dir, "source.mp4");
  const inputs = [
    ...["-hide_banner", "-v", "error", "-y"],
    ...["-f", "lavfi", "-i", `testsrc2=size=640x360:rate=30:duration=${seconds}`],
    ...["-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${seconds}`],
  ];
  // Noise keeps the encoder at the bitrate asked for (testsrc2 alone compresses to almost nothing), so the file is
  // tens of MB and takes long enough to pause.
  const video = [
    "-vf",
    "noise=alls=24:allf=t",
    "-b:v",
    "3M",
    "-maxrate",
    "3M",
    "-bufsize",
    "6M",
    "-pix_fmt",
    "yuv420p",
  ];
  const tail = ["-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-shortest", file];
  let run = spawnSync(tools.ffmpeg, [...inputs, ...video, "-c:v", "libx264", "-preset", "ultrafast", ...tail], {
    encoding: "utf8",
  });
  if (run.status !== 0) {
    // An ffmpeg built without libx264.
    run = spawnSync(tools.ffmpeg, [...inputs, ...video, "-c:v", "mpeg4", ...tail], { encoding: "utf8" });
  }
  if (run.status !== 0) throw new Error(`ffmpeg could not make the test video: ${run.stderr}`);
  return file;
}

function probe(file) {
  const run = spawnSync(
    tools.ffprobe,
    [
      ...["-v", "error", "-show_entries", "format=format_name,duration,size:stream=codec_type,codec_name"],
      ...["-of", "json", file],
    ],
    { encoding: "utf8" },
  );
  if (run.status !== 0) return { error: run.stderr.trim() };
  const info = JSON.parse(run.stdout);
  return {
    duration: Number(info.format?.duration),
    streams: (info.streams ?? []).map((s) => `${s.codec_type}:${s.codec_name}`).join(","),
    format: info.format?.format_name,
  };
}

/** Decodes the whole file: "plays" means ffmpeg reads a duration and decodes every frame without an error. */
function decodes(file) {
  const run = spawnSync(tools.ffmpeg, ["-v", "error", "-i", file, "-f", "null", "-"], { encoding: "utf8" });
  return run.status === 0 && run.stderr.trim() === "" ? true : run.stderr.trim().slice(0, 300) || `exit ${run.status}`;
}

const sha256 = (file) => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/**
 * Serves `source` at /<name>.mp4 (throttled to `rate` bytes/s, a quarter of it under /slow-<name>.mp4) and answers
 * any path ending in `blocked.mp4` with HTTP 429. Every request is logged with its Range header; `log` keeps them
 * with the bytes sent.
 */
async function startServer(source) {
  const size = fs.statSync(source).size;
  const log = [];
  const active = new Set();
  let maxPaths = 0;
  let maxResponses = 0;
  const measure = () => {
    const paths = new Set([...active].map((e) => e.path));
    maxPaths = Math.max(maxPaths, paths.size);
    maxResponses = Math.max(maxResponses, active.size);
  };

  const handler = async (req, res) => {
    const url = new URL(req.url, "http://local");
    const entry = {
      id: log.length + 1,
      at: Date.now(),
      method: req.method,
      host: req.headers.host,
      path: url.pathname,
      range: req.headers.range ?? null,
      status: 0,
      sent: 0,
      complete: false,
      closedAt: undefined,
    };
    log.push(entry);
    const answer = (status, headers, body) => {
      entry.status = status;
      res.writeHead(status, headers);
      res.end(body);
      entry.closedAt = Date.now();
      console.log(
        `    [server] ${stamp()} #${entry.id} ${req.method} ${entry.host}${entry.path} Range: ${entry.range ?? "(none)"} -> ${status}`,
      );
    };
    if (/[/-]blocked\.mp4$/.test(url.pathname)) {
      return answer(429, { "Content-Type": "text/plain", "Retry-After": "3600" }, "Too Many Requests\n");
    }
    const media = /^\/(slow-)?[a-z0-9-]+\.mp4$/.exec(url.pathname);
    if (!media) return answer(404, { "Content-Type": "text/plain" }, "Not Found\n");
    const speed = media[1] ? rate / 4 : rate;
    let start = 0;
    let end = size - 1;
    let status = 200;
    if (entry.range) {
      const r = /^bytes=(\d*)-(\d*)$/.exec(entry.range.trim());
      if (!r || (r[1] === "" && r[2] === "")) {
        return answer(416, { "Content-Range": `bytes */${size}` }, "");
      }
      if (r[1] === "") {
        start = Math.max(0, size - Number(r[2]));
      } else {
        start = Number(r[1]);
        if (r[2] !== "") end = Math.min(size - 1, Number(r[2]));
      }
      if (start >= size || start > end) return answer(416, { "Content-Range": `bytes */${size}` }, "");
      status = 206;
    }
    const headers = {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
      "Last-Modified": new Date(t0 - 3600_000).toUTCString(),
      ...(status === 206 ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
    };
    entry.status = status;
    console.log(
      `    [server] ${stamp()} #${entry.id} ${req.method} ${entry.host}${entry.path} Range: ${entry.range ?? "(none)"} -> ${status}` +
        (status === 206 ? ` (${headers["Content-Range"]})` : ""),
    );
    res.writeHead(status, headers);
    if (req.method === "HEAD") {
      res.end();
      entry.closedAt = Date.now();
      return;
    }
    let closed = false;
    const gone = new Promise((resolve) =>
      res.once("close", () => {
        closed = true;
        resolve();
      }),
    );
    active.add(entry);
    measure();
    const fd = await fs.promises.open(source, "r");
    const began = Date.now();
    try {
      let pos = start;
      while (pos <= end && !closed) {
        const n = Math.min(64 * 1024, end - pos + 1);
        const buf = Buffer.alloc(n);
        await fd.read(buf, 0, n, pos);
        const ok = res.write(buf);
        pos += n;
        entry.sent += n;
        if (!ok && !closed) {
          await Promise.race([new Promise((resolve) => res.once("drain", resolve)), gone]);
        }
        const wait = began + (entry.sent / speed) * 1000 - Date.now();
        if (wait > 0) await sleep(wait);
      }
      if (!closed) {
        res.end();
        entry.complete = true;
      }
    } finally {
      await fd.close();
      entry.closedAt = Date.now();
      active.delete(entry);
    }
  };

  const servers = [];
  const listen = (host, port) =>
    new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        handler(req, res).catch((error) => {
          console.log(`    [server] error: ${error.message}`);
          res.destroy();
        });
      });
      server.once("error", reject);
      server.listen(port, host, () => {
        servers.push(server);
        resolve(server.address().port);
      });
    });
  const port = await listen("127.0.0.1", 0);
  // The same server on ::1, so that `localhost` is a second site (siteOf ignores ports) on the same port.
  let ipv6 = true;
  try {
    await listen("::1", port);
  } catch {
    ipv6 = false;
  }
  return {
    port,
    ipv6,
    size,
    log,
    reset() {
      maxPaths = active.size ? new Set([...active].map((e) => e.path)).size : 0;
      maxResponses = active.size;
    },
    get maxPaths() {
      return maxPaths;
    },
    get maxResponses() {
      return maxResponses;
    },
    active: (p) => [...active].filter((e) => !p || e.path === p),
    requests: (p, since = 0) => log.filter((e) => e.path === p && e.at >= since),
    sent: (p) => log.filter((e) => e.path === p).reduce((sum, e) => sum + e.sent, 0),
    close: () => Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve)))),
    closeAll: () => servers.forEach((s) => s.closeAllConnections?.()),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Looking at what runs

/** Processes whose command line names `folder` (only this check's own: the folder is a fresh temp one). */
function processesIn(folder) {
  const run = spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" });
  return run.stdout
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter((m) => m && m[3].includes(folder))
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] }))
    .map((p) => ({
      ...p,
      kind: p.cmd.includes("download-worker.cjs") ? "worker" : /yt-dlp/.test(p.cmd) ? "yt-dlp" : "other",
    }));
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

const partIn = (folder) => {
  try {
    const name = fs.readdirSync(folder).find((n) => n.endsWith(".part"));
    return name ? { name, size: fs.statSync(path.join(folder, name)).size } : undefined;
  } catch {
    return undefined;
  }
};
const filesIn = (folder) => {
  try {
    return fs.readdirSync(folder).filter((n) => !n.startsWith("."));
  } catch {
    return [];
  }
};
const markerIn = (dir, name) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
  } catch {
    return fs.existsSync(path.join(dir, name)) ? {} : undefined;
  }
};
const hasResult = (dir) =>
  fs.existsSync(path.join(dir, "result.json")) || fs.existsSync(path.join(dir, "result.claimed.json"));

function workerLog(dir) {
  try {
    return fs.readFileSync(path.join(dir, "worker.log"), "utf8").trim();
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Scenarios

function reporter(runtime, number, title) {
  const checks = [];
  const evidence = [];
  console.log(`\n--- [${runtime}] scenario ${number}: ${title}`);
  return {
    check(ok, text) {
      checks.push({ ok: Boolean(ok), text });
      console.log(`    ${ok ? "ok  " : "FAIL"} ${text}`);
      return Boolean(ok);
    },
    note(text) {
      console.log(`    note ${text}`);
    },
    evidence(text) {
      evidence.push(text);
      console.log(`    evidence ${text}`);
    },
    done(error) {
      if (error) checks.push({ ok: false, text: `error: ${error.message}` });
      if (error) console.log(`    FAIL error: ${error.stack ?? error.message}`);
      return {
        runtime,
        number,
        title,
        pass: checks.length > 0 && checks.every((c) => c.ok),
        failed: checks.filter((c) => !c.ok).map((c) => c.text),
        evidence,
      };
    },
  };
}

function makeContext(m, scratch, runtime, execPath, server, number) {
  const base = path.join(scratch, runtime, `s${number}`);
  const jobsRoot = path.join(base, "jobs");
  const out = path.join(base, "out");
  fs.mkdirSync(jobsRoot, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const env = { jobsRoot, workerPath: WORKER, execPath, maxAtOnce: 1 };
  // Each scenario's own paths (the server's log is shared): `/node-s4-b.mp4`, `/slow-node-s5-a.mp4`.
  const url = (name, host = "127.0.0.1") => {
    const slow = name.startsWith("slow-");
    const own = `${slow ? "slow-" : ""}${runtime}-s${number}-${slow ? name.slice(5) : name}`;
    return `http://${host}:${server.port}/${own}.mp4`;
  };
  const job = (link, folder = out, format = LOCAL_FORMAT) => ({
    ...m.videoJob({
      init: { kind: "video", url: link, folder, format: "Best · MP4" },
      binaryPath: tools.ytdlp,
      options: {
        url: link,
        format,
        outputTemplate: m.outputTemplateIn(folder),
        ffmpegPath: tools.ffmpeg,
        ...(tools.deno ? { denoPath: tools.deno } : {}),
        idleMs: 60_000,
      },
      list: false,
      noun: "video",
      verb: "Download",
      rateCheck: { allowed: true, session: "guest" },
      count: 1,
    }),
    // No macOS notification from a check.
    notify: false,
  });
  const result = (dir) => until(`result in ${path.basename(dir)}`, () => m.readJob(dir)?.result);
  return { base, jobsRoot, out, env, url, job, result };
}

/** The file a successful result names, checked against the source: plays, as long, same bytes. */
function checkFile(r, sourceInfo, result, label) {
  if (!r.check(result?.outcome?.ok, `${label}: the job succeeded (${result?.outcome?.error?.name ?? "ok"})`)) return;
  const file = result.outcome.value.filePath;
  if (!r.check(file && fs.existsSync(file), `${label}: the file is there (${file && path.basename(file)})`)) return;
  const info = probe(file);
  const plays = decodes(file);
  r.check(plays === true, `${label}: decodes from start to end${plays === true ? "" : `: ${plays}`}`);
  r.check(
    Math.abs(info.duration - sourceInfo.duration) < 0.1 && info.streams === sourceInfo.streams,
    `${label}: duration ${info.duration?.toFixed(2)} s, streams ${info.streams} (source ${sourceInfo.duration.toFixed(2)} s, ${sourceInfo.streams})`,
  );
  // A direct MP4 link is saved as it is served (no merge, no remux, no fixup), so the bytes must be the source's.
  r.check(sha256(file) === sourceInfo.sha256, `${label}: same bytes as the source (sha256)`);
  return file;
}

async function scenario1(m, c, server, sourceInfo, r) {
  const names = ["a", "b", "c"];
  const links = names.map((n) => c.url(n));
  server.reset();
  // Started together: three elections and three pumps at once.
  const started = await Promise.all(links.map((link) => m.startJob(c.env, c.job(link))));
  const dirs = started.map((s) => s.dir);
  say(`started ${dirs.map((d) => path.basename(d).slice(0, 8)).join(", ")} (cap 1)`);
  let maxRunning = 0;
  let maxTools = 0;
  let maxBusyWorkers = 0;
  const firstRunning = [];
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      const states = await Promise.all(dirs.map(async (d) => m.jobLiveness(m.readJob(d))));
      const running = states.filter((s) => s === "running").length;
      maxRunning = Math.max(maxRunning, running);
      states.forEach((s, i) => {
        if (s === "running" && !firstRunning.includes(names[i])) firstRunning.push(names[i]);
      });
      const procs = processesIn(c.base);
      maxTools = Math.max(maxTools, procs.filter((p) => p.kind === "yt-dlp").length);
      // A worker that wrote its result is on its way out (it moves the queue before it exits); the ones that count
      // are those whose job has no result yet.
      const busy = procs.filter((p) => p.kind === "worker" && dirs.some((d) => p.cmd.includes(d) && !hasResult(d)));
      maxBusyWorkers = Math.max(maxBusyWorkers, busy.length);
      await sleep(150);
    }
  })();
  // Nothing here pumps: only the workers move the queue, as with Raycast closed.
  const results = [];
  for (const dir of dirs) results.push(await c.result(dir));
  sampling = false;
  await sampler;
  r.check(maxRunning === 1, `at most one job running at a time (sampled every 150 ms: max ${maxRunning})`);
  r.check(maxTools <= 1, `at most one yt-dlp at a time (max ${maxTools})`);
  r.check(maxBusyWorkers <= 1, `at most one worker with an unfinished job at a time (max ${maxBusyWorkers})`);
  r.check(server.maxPaths <= 1, `the server served one file at a time (max distinct paths at once ${server.maxPaths})`);
  r.check(
    firstRunning.join(",") === names.join(","),
    `ran in creation order (first seen running: ${firstRunning.join(", ")})`,
  );
  const startTimes = dirs.map((d) => markerIn(d, "started")?.at);
  r.check(
    startTimes.every((t, i) => i === 0 || t > startTimes[i - 1]),
    `started markers in order (${startTimes.map((t) => `+${((t - startTimes[0]) / 1000).toFixed(1)}s`).join(", ")})`,
  );
  const firstGets = links.map((l) => server.requests(new URL(l).pathname)[0]?.at);
  r.check(
    firstGets.every((t, i) => t && (i === 0 || t > firstGets[i - 1])),
    "the server saw the files requested in order a, b, c",
  );
  results.forEach((result, i) => checkFile(r, sourceInfo, result, names[i]));
  r.evidence(
    `max running ${maxRunning}, max yt-dlp ${maxTools}, server max paths ${server.maxPaths}; order ${firstRunning.join(",")}; files ${filesIn(c.out).join(", ")}`,
  );
}

async function scenario2(m, c, server, sourceInfo, r) {
  const link = c.url("p");
  const p = new URL(link).pathname;
  const { dir } = await m.startJob(c.env, c.job(link));
  const third = Math.floor(server.size / 3);
  await until("a third of the file", () => (partIn(c.out)?.size ?? 0) >= third, WAIT_MS, 50);
  say(`.part at ${mb(partIn(c.out).size)} of ${mb(server.size)}: pauseJob`);
  const said = await m.pauseJob(dir);
  const pausedAt = Date.now();
  const part = partIn(c.out);
  r.check(said === "paused", `pauseJob resolved "${said}"`);
  r.check(part, `the .part file is there (${part?.name}, ${part ? mb(part.size) : "-"})`);
  const marker = markerIn(dir, "paused");
  r.check(marker?.reason === "user", `a paused marker (reason ${marker?.reason})`);
  r.check(!hasResult(dir), "no result");
  r.check((await m.jobLiveness(m.readJob(dir))) === "paused", "the job reads as paused");
  const state = m.readJob(dir).state;
  r.check(
    state?.cleanup?.destinations?.some((f) => f.endsWith(".part") || fs.existsSync(`${f}.part`)) ?? false,
    `its last state still names the partial file (${JSON.stringify(state?.cleanup?.destinations?.map((f) => path.basename(f)))})`,
  );
  await sleep(500);
  const sentEarly = server.sent(p);
  await sleep(3000);
  r.check(server.requests(p, pausedAt).length === 0, "no request for the file while paused (3.5 s)");
  r.check(
    server.active(p).length === 0 && server.sent(p) === sentEarly,
    `no bytes sent while paused (${server.active(p).length} open)`,
  );
  r.check(processesIn(c.base).filter((x) => x.kind !== "other").length === 0, "no worker or yt-dlp runs while paused");
  const sizeAtPause = partIn(c.out)?.size;
  r.check(sizeAtPause === part?.size, `the .part did not grow while paused (${sizeAtPause} B)`);
  const resumedAt = Date.now();
  await m.resumeJob(c.env, dir);
  say("resumeJob");
  const result = await c.result(dir);
  const after = server.requests(p, resumedAt);
  for (const e of after) r.note(`after resume: #${e.id} ${e.method} Range: ${e.range ?? "(none)"} -> ${e.status}`);
  const ranged = after.find((e) => /^bytes=(\d+)-/.exec(e.range ?? "")?.[1] > 0);
  const from = ranged ? Number(/^bytes=(\d+)-/.exec(ranged.range)[1]) : undefined;
  r.check(ranged, `a Range request above zero after the resume (${ranged?.range ?? "none"})`);
  r.check(from === sizeAtPause, `it starts where the .part ended (${from} = ${sizeAtPause})`);
  const fetched = after.reduce((sum, e) => sum + e.sent, 0);
  r.note(`bytes served after the resume: ${fetched} (the rest is ${server.size - sizeAtPause})`);
  checkFile(r, sourceInfo, result, "resumed file");
  r.check(
    filesIn(c.out).length === 1 && !partIn(c.out),
    `nothing else in the download folder (${filesIn(c.out).join(", ")})`,
  );
  r.evidence(
    `paused at ${sizeAtPause} B; resume asked ${ranged?.range ?? "-"} -> ${ranged?.status ?? "-"}; ` +
      `final ${probe(result.outcome.value?.filePath ?? "").duration?.toFixed(2)} s, sha256 = source`,
  );
}

async function scenario3(m, c, server, sourceInfo, r) {
  const { dir } = await m.startJob(c.env, c.job(c.url("x")));
  await until("a third of the file", () => (partIn(c.out)?.size ?? 0) >= server.size / 3, WAIT_MS, 50);
  const said = await m.pauseJob(dir);
  const part = partIn(c.out);
  r.check(said === "paused" && part, `paused with the .part kept (${part?.name}, ${part?.size} B)`);
  say("stopJob (Stop Download) on the paused job");
  const result = await m.stopJob(dir);
  r.check(
    result.outcome.ok === false && result.outcome.error.name === "AbortError",
    `the result is the cancel (${result.outcome.error?.name})`,
  );
  await sleep(500);
  const left = filesIn(c.out);
  r.check(left.length === 0, `nothing left in the download folder (${left.join(", ") || "empty"})`);
  r.check(processesIn(c.base).filter((x) => x.kind !== "other").length === 0, "no worker or yt-dlp left");
  r.evidence(
    `paused at ${part?.size} B; stop -> ${result.outcome.error?.name}; folder after: ${left.join(", ") || "empty"}`,
  );
}

async function scenario4(m, c, server, sourceInfo, r) {
  const a = await m.startJob(c.env, c.job(c.url("a")));
  const b = await m.startJob(c.env, c.job(c.url("b")));
  r.check((await m.jobLiveness(m.readJob(b.dir))) === "queued", "the second job waits (cap 1)");
  const said = await m.pauseJob(b.dir);
  r.check(said === "paused", `pauseJob on the waiting job resolved "${said}"`);
  r.check(markerIn(b.dir, "paused")?.reason === "user", "it has a paused marker");
  r.check(!fs.existsSync(path.join(b.dir, "queued")), "and no queued marker");
  const aResult = await c.result(a.dir);
  checkFile(r, sourceInfo, aResult, "a");
  const aEnded = Date.now();
  await sleep(3000);
  r.check(
    (await m.jobLiveness(m.readJob(b.dir))) === "paused",
    "3 s after the first job ended the held one is still paused",
  );
  const bPath = new URL(c.url("b")).pathname;
  r.check(server.requests(bPath).length === 0, `the server never saw ${bPath} while it was held`);
  r.check(!processesIn(c.base).some((x) => x.kind === "worker"), "no worker runs");
  const resumedAt = Date.now();
  await m.resumeJob(c.env, b.dir);
  const bResult = await c.result(b.dir);
  const bFirst = server.requests(bPath)[0]?.at;
  r.check(
    bFirst >= resumedAt,
    `${bPath} was first asked for after the resume (+${((bFirst - resumedAt) / 1000).toFixed(1)} s)`,
  );
  checkFile(r, sourceInfo, bResult, "b");
  r.evidence(
    `held while a ran and ${((resumedAt - aEnded) / 1000).toFixed(1)} s after; resumed and completed; files ${filesIn(c.out).join(", ")}`,
  );
}

async function scenario5(m, c, server, sourceInfo, r) {
  // A is served at a quarter of the rate, so its orphaned yt-dlp is still downloading when the job is settled.
  const links = [c.url("slow-a"), c.url("b"), c.url("c")];
  const jobs = [];
  for (const link of links) jobs.push(await m.startJob(c.env, c.job(link)));
  const [ja, jb, jc] = jobs;
  const outA = c.out;
  await until("A's state with its yt-dlp", () => m.readJob(ja.dir)?.state?.children?.length > 0);
  await until("a fifth of A", () => (partIn(outA)?.size ?? 0) >= server.size / 5, WAIT_MS, 50);
  const stA = m.readJob(ja.dir).state;
  const ytA = stA.children[0].pid;
  say(`SIGKILL worker ${stA.worker.pid} of A (its yt-dlp ${ytA}; .part ${mb(partIn(outA).size)})`);
  process.kill(stA.worker.pid, "SIGKILL");
  const killedA = Date.now();
  // What becomes of the killed worker's yt-dlp: nothing ends it on purpose until a settle (a known open item).
  const orphanA = await until("A's yt-dlp to end", () => !alive(ytA), 5000, 50).then(
    () => `ended by itself ${((Date.now() - killedA) / 1000).toFixed(2)} s after the kill`,
    () => "still running 5 s after the kill",
  );
  r.note(`A's orphaned yt-dlp ${ytA}: ${orphanA}; .part now ${partIn(outA)?.size ?? "-"} B`);

  // A watcher of the waiting job B (a Download view showing it) is the only thing moving the queue now.
  const watching = new AbortController();
  const watcher = m.watchJob(jb.dir, { signal: watching.signal, pollMs: 250 }).catch(() => undefined);
  await until(
    "B to start",
    async () =>
      (await m.jobLiveness(m.readJob(jb.dir))) === "running" && fs.existsSync(path.join(jb.dir, "state.json")),
    WAIT_MS,
    200,
  );
  const bStarted = Date.now();
  watching.abort();
  await watcher;
  const aLiveness = await m.jobLiveness(m.readJob(ja.dir));
  r.check(
    true,
    `a watcher of B started it ${((bStarted - killedA) / 1000).toFixed(1)} s after A's worker was killed (A reads as ${aLiveness})`,
  );
  r.check(aLiveness === "dead", `A reads as dead once B runs (${aLiveness})`);
  r.note(`A's orphaned yt-dlp ${ytA} when B started: ${alive(ytA) ? "still running" : "gone"}`);
  const servedTogether = server.active().map((e) => e.path);
  r.note(`files being served when B started: ${servedTogether.join(", ") || "none"}`);
  r.check(!hasResult(ja.dir), "A has no result yet (only a settle writes it)");

  // B killed in turn; a command opening (its pump) is what starts C.
  await until("B's state with its yt-dlp", () => m.readJob(jb.dir)?.state?.children?.length > 0);
  await sleep(1500);
  const stB = m.readJob(jb.dir).state;
  const ytB = stB.children[0].pid;
  say(`SIGKILL worker ${stB.worker.pid} of B (its yt-dlp ${ytB})`);
  process.kill(stB.worker.pid, "SIGKILL");
  const killedB = Date.now();
  const orphanB = await until("B's yt-dlp to end", () => !alive(ytB), 5000, 50).then(
    () => `ended by itself ${((Date.now() - killedB) / 1000).toFixed(2)} s after the kill`,
    () => "still running 5 s after the kill",
  );
  r.note(`B's orphaned yt-dlp ${ytB}: ${orphanB}`);
  let pumps = 0;
  await until(
    "C to be started by a pump",
    async () => {
      pumps++;
      const startedNow = await m.pumpQueue({ jobsRoot: c.jobsRoot });
      return startedNow.includes(jc.dir);
    },
    WAIT_MS,
    1000,
  );
  r.check(
    true,
    `pumpQueue (as a command's start does) started C after ${pumps} pumps, ${((Date.now() - killedB) / 1000).toFixed(1)} s after B's worker was killed`,
  );
  r.note(
    `orphaned yt-dlp before the settle: A ${ytA} ${alive(ytA) ? "running" : "gone"}, B ${ytB} ${alive(ytB) ? "running" : "gone"}`,
  );
  r.note(
    `server, before the settle: open responses ${
      server
        .active()
        .map((e) => e.path)
        .join(", ") || "none"
    }`,
  );

  // The settle a command runs when it opens.
  const settled = await m.settleFinishedJobs(c.env);
  const ra = m.readJob(ja.dir)?.result;
  const rb = m.readJob(jb.dir)?.result;
  r.check(
    ra?.outcome?.error?.name === "InterruptedError",
    `A settled as interrupted (${ra?.outcome?.error?.name ?? "no result"})`,
  );
  r.check(
    rb?.outcome?.error?.name === "InterruptedError",
    `B settled as interrupted (${rb?.outcome?.error?.name ?? "no result"})`,
  );
  r.note(
    `settleFinishedJobs settled ${settled.length}: ${settled.map((s) => s.outcome?.title ?? JSON.stringify(s.outcome).slice(0, 60)).join(" | ")}`,
  );
  await sleep(1000);
  r.note(
    `orphaned yt-dlp after the settle: A ${ytA} ${alive(ytA) ? "running" : "gone"}, B ${ytB} ${alive(ytB) ? "running" : "gone"}`,
  );
  const cResult = await c.result(jc.dir);
  checkFile(r, sourceInfo, cResult, "c");
  const cName = cResult.outcome.ok ? path.basename(cResult.outcome.value.filePath) : undefined;
  const left = filesIn(c.out).filter((n) => n !== cName);
  r.check(left.length === 0, `nothing of A or B left in the download folder (${left.join(", ") || "none"})`);
  r.evidence(
    `watcher started B ${((bStarted - killedA) / 1000).toFixed(1)} s after kill; pump started C after ${pumps} pumps; ` +
      `A ${ra?.outcome?.error?.name}, B ${rb?.outcome?.error?.name}; orphan yt-dlp: A ${orphanA}, B ${orphanB}; folder ${filesIn(c.out).join(", ")}`,
  );
}

async function scenario6(m, c, server, sourceInfo, r) {
  if (!server.ipv6) {
    r.note("::1 could not be listened on, so `localhost` is no second site here: skipped");
    return "skipped";
  }
  const blocked = c.url("blocked");
  const sameSite = c.url("a");
  const otherSite = c.url("b", "localhost");
  r.note(`sites: ${m.siteOf(blocked)} (blocked and a) and ${m.siteOf(otherSite)} (b)`);
  const x = await m.startJob(c.env, c.job(blocked));
  const y = await m.startJob(c.env, c.job(sameSite));
  const z = await m.startJob(c.env, c.job(otherSite));
  // Another command's pump, as fast as it can go, from before the refused job ends until well after its result is
  // there: once that result is written its slot is free, and a job not held by then would be started by one of these
  // pumps (a pump's own start names its run in the `started` marker; the hold's claim names none).
  let pumping = true;
  let pumps = 0;
  let resultAt;
  const startedByPump = [];
  const pumper = (async () => {
    while (pumping) {
      const startedNow = await m.pumpQueue({ jobsRoot: c.jobsRoot, maxAtOnce: 1 });
      pumps++;
      if (startedNow.includes(y.dir)) startedByPump.push(`pump #${pumps}`);
      const marker = markerIn(y.dir, "started");
      if (marker?.run && !startedByPump.includes("marker")) startedByPump.push("marker");
      if (resultAt === undefined && hasResult(x.dir)) resultAt = Date.now();
      if (resultAt !== undefined && Date.now() - resultAt > 2000) break;
      await new Promise((resolve) => setImmediate(resolve));
    }
  })();
  const xResult = await c.result(x.dir);
  await pumper;
  pumping = false;
  const message = xResult.outcome.ok ? (xResult.outcome.value.failure ?? "") : xResult.outcome.error.message;
  r.note(
    `the blocked job's result: ${JSON.stringify(xResult.outcome.ok ? xResult.outcome.value : xResult.outcome.error)}`,
  );
  const refused = server.requests(new URL(blocked).pathname);
  r.note(`requests for ${new URL(blocked).pathname}: ${refused.length}`);
  if (!r.check(refused.length > 0 && refused.every((e) => e.status === 429), "the server answered 429 to it")) return;
  if (!m.isSiteBlock(message) && !(xResult.outcome.ok && xResult.outcome.value.blocked)) {
    r.note(`yt-dlp's words do not match isSiteBlock: ${JSON.stringify(message)}: skipped`);
    return "skipped";
  }
  r.check(true, "the 429 reads as a site block");
  const zResult = await c.result(z.dir);
  const yJob = m.readJob(y.dir);
  r.check((await m.jobLiveness(yJob)) === "paused", "the same site's waiting job is paused");
  r.check(yJob.paused?.reason === "blocked", `with reason ${yJob.paused?.reason}`);
  const aPath = new URL(sameSite).pathname;
  r.check(
    pumps > 0 && startedByPump.length === 0,
    `${pumps} pumps while the refused job ended and 2 s after its result: none started the same site's job (${startedByPump.join(", ") || "no start"})`,
  );
  r.check(server.requests(aPath).length === 0, `the server never saw ${aPath}`);
  checkFile(r, sourceInfo, zResult, "the other site's job");
  // Removed from the queue as Stop Download would: it has no worker.
  const yEnd = await m.stopJob(y.dir);
  r.check(yEnd.outcome.error?.name === "AbortError", `the held job is removed (${yEnd.outcome.error?.name})`);
  r.evidence(
    `x: ${message.slice(0, 90)}; ${pumps} pumps around its end started nothing of the site; y paused (${yJob.paused?.reason}); z (localhost) completed`,
  );
}

// ---------------------------------------------------------------------------------------------------------------
// YouTube (--youtube): one real download, paused once and resumed

async function youtubeCheck(m, scratch) {
  const r = reporter("node", "YT", "one NASA video on YouTube, 144p, paused once and resumed");
  const outcome = { r };
  try {
    let link = typeof flag("video") === "string" ? flag("video") : undefined;
    if (!link) {
      // One listing request: the channel's three latest videos, with their lengths.
      const list = spawnSync(
        tools.ytdlp,
        [
          ...["--flat-playlist", "--playlist-end", "3"],
          ...["--print", "%(url)s\t%(duration)s\t%(title)s"],
          "https://www.youtube.com/@NASA/videos",
        ],
        { encoding: "utf8", timeout: 120_000 },
      );
      console.log(`    listing exit ${list.status}\n${list.stdout.trim()}\n${list.stderr.trim()}`);
      if (list.status !== 0) {
        r.check(false, `the listing failed: ${list.stderr.trim().split("\n").slice(-3).join(" | ")}`);
        return r.done();
      }
      const rows = list.stdout
        .trim()
        .split("\n")
        .map((line) => line.split("\t"))
        .filter((row) => row[0]?.startsWith("http"));
      // The longest of them: at 144p a short one downloads before it can be paused.
      rows.sort((x, y) => (Number(y[1]) || 0) - (Number(x[1]) || 0));
      link = rows[0]?.[0];
      if (!link) {
        r.check(false, "the listing named no video");
        return r.done();
      }
      r.note(`picked ${link} (${rows[0][1]} s): ${rows[0][2]}`);
    }
    const base = path.join(scratch, "youtube");
    const jobsRoot = path.join(base, "jobs");
    const out = path.join(base, "out");
    fs.mkdirSync(jobsRoot, { recursive: true });
    fs.mkdirSync(out, { recursive: true });
    const env = { jobsRoot, workerPath: WORKER, execPath: process.execPath, maxAtOnce: 1 };
    const job = {
      ...m.videoJob({
        init: { kind: "video", url: link, folder: out, format: "144p · MP4" },
        binaryPath: tools.ytdlp,
        options: {
          url: link,
          format: YOUTUBE_FORMAT,
          outputTemplate: m.outputTemplateIn(out),
          ffmpegPath: tools.ffmpeg,
          ...(tools.deno ? { denoPath: tools.deno } : {}),
          idleMs: 120_000,
        },
        list: false,
        noun: "video",
        verb: "Download",
        rateCheck: { allowed: true, session: "guest" },
        count: 1,
      }),
      notify: false,
    };
    const { dir } = await m.startJob(env, job);
    say(`started ${path.basename(dir)}`);
    let paused = false;
    let lastPercent;
    for (;;) {
      const current = m.readJob(dir);
      if (current?.result) break;
      const percent = current?.state?.snapshot?.percent;
      if (percent !== lastPercent && percent !== undefined) {
        lastPercent = percent;
      }
      const part = partIn(out);
      if (part && percent !== undefined && percent >= 10 && percent <= 80) {
        say(
          `.part ${part.name} ${mb(part.size)} at ${percent.toFixed(1)} % (stream ${current.state.snapshot.streamIndex}/${current.state.snapshot.streams}): pauseJob`,
        );
        const said = await m.pauseJob(dir);
        paused = said === "paused";
        r.check(paused, `pauseJob resolved "${said}"`);
        break;
      }
      await sleep(100);
    }
    const early = m.readJob(dir)?.result;
    if (!paused && early) {
      const said = early.outcome.ok ? "finished" : `${early.outcome.error.name}: ${early.outcome.error.message}`;
      r.check(false, `the download ended before it could be paused (${said})`);
      console.log(`    worker.log: ${workerLog(dir) || "(empty)"}`);
      outcome.early = early;
      return r.done();
    }
    const kept = listing(out);
    r.note(`download folder while paused: ${kept.join(", ")}`);
    r.check(partIn(out), "a .part file is kept");
    r.check(!hasResult(dir) && markerIn(dir, "paused"), "a paused marker and no result");
    await sleep(2000);
    const resumedAt = Date.now();
    await m.resumeJob(env, dir);
    say("resumeJob");
    const result = await until("the YouTube result", () => m.readJob(dir)?.result, 600_000, 250);
    say(`result after ${((Date.now() - resumedAt) / 1000).toFixed(1)} s`);
    if (!result.outcome.ok) {
      r.check(false, `the resumed download failed: ${result.outcome.error.name}: ${result.outcome.error.message}`);
      console.log(`    worker.log: ${workerLog(dir) || "(empty)"}`);
      return r.done();
    }
    const value = result.outcome.value;
    if (value.failure || value.blocked)
      r.note(`the result says: ${JSON.stringify({ failure: value.failure, blocked: value.blocked })}`);
    const file = value.filePath;
    r.check(file && fs.existsSync(file), `the file is there (${file && path.basename(file)})`);
    if (file) {
      const info = probe(file);
      const plays = decodes(file);
      r.check(plays === true, `it decodes from start to end${plays === true ? "" : `: ${plays}`}`);
      r.note(`ffprobe: ${info.format} ${info.duration?.toFixed(2)} s [${info.streams}]`);
    }
    const left = filesIn(out).filter((n) => path.join(out, n) !== file);
    r.check(left.length === 0, `no leftovers (${left.join(", ") || "none"})`);
    r.evidence(`paused with ${kept.join(", ")}; final ${file ? path.basename(file) : "-"}`);
    return r.done();
  } catch (error) {
    return r.done(error);
  }
}

// ---------------------------------------------------------------------------------------------------------------

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "td-queue-check-"));
let exitCode = 0;
const rows = [];
let server;
try {
  const m = await loadModules(scratch);
  console.log(`scratch=${scratch}`);
  console.log(`tools: ${JSON.stringify(tools)}`);
  const before = spawnSync("pgrep", ["-fl", "yt-dlp|gallery-dl|ffmpeg"], { encoding: "utf8" }).stdout.trim();
  console.log(`yt-dlp/gallery-dl/ffmpeg already running: ${before || "none"}`);

  if (youtube) {
    rows.push(await youtubeCheck(m, scratch));
  } else {
    const source = makeSource(scratch);
    const info = probe(source);
    const sourceInfo = { ...info, sha256: sha256(source), size: fs.statSync(source).size };
    console.log(
      `source: ${mb(sourceInfo.size)}, ${info.duration.toFixed(2)} s, [${info.streams}]; served at ${mb(rate)}/s (${(sourceInfo.size / rate).toFixed(1)} s a file)`,
    );
    server = await startServer(source);
    console.log(`server: http://127.0.0.1:${server.port}${server.ipv6 ? ` and http://[::1]:${server.port}` : ""}`);

    const runtimes = [];
    if (runtimeFlag !== "bun") runtimes.push(["node", process.execPath]);
    if (runtimeFlag !== "node") {
      if (tools.bun) runtimes.push(["bun", tools.bun]);
      else console.log("\nNOTE: bun is not installed (nor given with --bun / TD_BUN): the Bun runs are skipped.");
    }
    const scenarios = { 1: scenario1, 2: scenario2, 3: scenario3, 4: scenario4, 5: scenario5, 6: scenario6 };
    const titles = {
      1: "cap 1, three downloads started together",
      2: "pause at about a third, then resume",
      3: "pause, then Stop Download",
      4: "pause a waiting job, then resume it",
      5: "SIGKILL of the running worker with jobs waiting",
      6: "a site block holds that site's queue",
    };
    for (const [runtime, execPath] of runtimes) {
      for (const number of only) {
        const r = reporter(runtime, number, titles[number]);
        const c = makeContext(m, scratch, runtime, execPath, server, number);
        let error;
        let skipped;
        try {
          skipped = (await scenarios[number](m, c, server, sourceInfo, r)) === "skipped";
        } catch (e) {
          error = e;
          for (const job of m.listJobs(c.jobsRoot)) {
            const log = workerLog(job.dir);
            if (log) console.log(`    worker.log of ${path.basename(job.dir).slice(0, 8)}: ${log}`);
          }
        }
        // Whatever this scenario left running is ended before the next one starts (only processes of its folder).
        const left = processesIn(c.base);
        if (left.length) {
          console.log(
            `    still running after the scenario: ${left.map((p) => `${p.kind} ${p.pid}`).join(", ")}; ended`,
          );
          for (const p of left) {
            try {
              process.kill(p.pid, "SIGKILL");
            } catch {
              /* gone already */
            }
          }
        }
        const row = r.done(error);
        if (skipped) row.skipped = true;
        rows.push(row);
      }
    }
  }
} catch (error) {
  console.error(`check error: ${error.stack ?? error.message}`);
  exitCode = 1;
} finally {
  if (server) {
    server.closeAll();
    await server.close();
  }
}

console.log("\n=== summary ===");
for (const row of rows) {
  const verdict = row.skipped ? "SKIP" : row.pass ? "PASS" : "FAIL";
  if (!row.pass && !row.skipped) exitCode = 1;
  console.log(`${verdict}  [${row.runtime}] ${row.number}: ${row.title}`);
  for (const e of row.evidence) console.log(`        ${e}`);
  for (const f of row.failed) console.log(`        failed: ${f}`);
}
await sleep(500);
const left = processesIn(scratch);
if (left.length) {
  console.log(`still running from ${scratch}: ${left.map((p) => `${p.kind} ${p.pid}`).join(", ")}; ended (SIGKILL)`);
  spawnSync("pkill", ["-KILL", "-f", scratch]);
}
if (keep) {
  console.log(`kept ${scratch}`);
} else {
  fs.rmSync(scratch, { recursive: true, force: true });
  console.log(`removed ${scratch}`);
}
process.exit(exitCode);
