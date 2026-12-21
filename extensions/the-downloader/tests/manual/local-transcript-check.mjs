// A terminal check of transcripts made on this Mac through the built worker (assets/download-worker.cjs), with the real
// yt-dlp, ffmpeg and desertant, driven by the client's own `startJob`, `stopJob` and `transcriptJob` (bundled with
// @raycast/api replaced by the test stub, as files-check.mjs does). It is not part of the test suite and is run by hand
// on a Mac with Apple Silicon where desertant is installed and its speech model downloaded:
//
//   node tests/manual/local-transcript-check.mjs [--only=1,2,…] [--keep]
//   node tests/manual/local-transcript-check.mjs --url=<a video's link>
//
// Without --url it never touches a real site. Its videos are recordings made with `say` and ffmpeg, served by an HTTP
// server it starts on 127.0.0.1 as a page whose JSON-LD names the video file and its length, with no captions. Each
// worker it starts runs under `sandbox-exec` with every network connection denied except to localhost, and with it the
// tools the worker starts: nothing (desertant's license check included) can reach anything but this server.
//
//   1  a spoken recording: the saved file has the note line and the spoken words; nothing is left in the job folder;
//      the page is read twice (details, captions) and the audio run, handed those details, reads it no more
//   2  a silent recording: the job ends with "No speech was found in this video."
//   3  a stop during the audio download (the server sends it slowly): no audio, part or transcript is left anywhere,
//      and yt-dlp is ended
//   4  a video longer than the cap (its page says 5 hours): refused before the audio is asked for
//
// --url: the controller's one real probe. The worker runs that link's transcript job with the real tools, unsandboxed,
// with the default cap of 4 hours, and the script prints the outcome and the transcript's first lines. It is one
// caption read and, for a video without captions, one audio download from that site; it is not counted in the
// extension's YouTube hour (that bookkeeping lives in Raycast).
//
// Everything goes into one folder under the system temp dir, removed at the end (unless --keep). Exits 1 on a failure.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKER = path.join(ROOT, "assets/download-worker.cjs");
const BIN = "/opt/homebrew/bin";
const TOOLS = {
  ytdlPath: path.join(BIN, "yt-dlp"),
  ffmpegPath: path.join(BIN, "ffmpeg"),
  denoPath: path.join(BIN, "deno"),
  forceIpv4: false,
  idleMs: 120_000,
};
const DESERTANT = path.join(BIN, "desertant");

const argv = process.argv.slice(2);
const flag = (name) => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const unknown = argv.filter((a) => !["only", "keep", "url"].some((k) => a === `--${k}` || a.startsWith(`--${k}=`)));
if (unknown.length > 0) {
  console.error("usage: node tests/manual/local-transcript-check.mjs [--only=1,2,…] [--keep] | --url=<link>");
  process.exit(2);
}
const keep = flag("keep") === true;
const realUrl = typeof flag("url") === "string" ? flag("url") : undefined;
const only = typeof flag("only") === "string" ? flag("only").split(",").map(Number) : [1, 2, 3, 4];
for (const [what, file] of [
  ["the built worker (npm run build-worker)", WORKER],
  ["yt-dlp", TOOLS.ytdlPath],
  ["ffmpeg", TOOLS.ffmpegPath],
  ["desertant", DESERTANT],
]) {
  if (!fs.existsSync(file)) {
    console.error(`missing ${what}: ${file}`);
    process.exit(2);
  }
}
if (process.platform !== "darwin" || process.arch !== "arm64") {
  console.error("this check needs a Mac with Apple Silicon");
  process.exit(2);
}

const t0 = Date.now();
const say = (...parts) => console.log(`t+${((Date.now() - t0) / 1000).toFixed(1)}s`, ...parts);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(what, fn, ms = 180_000, every = 100) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`no ${what} within ${ms / 1000} s`);
    await sleep(every);
  }
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "local-transcript-check-"));

// ---------------------------------------------------------------------------------------------------------------
// The client modules, bundled as a command runs them.

async function loadModules() {
  const outfile = path.join(scratch, "modules.mjs");
  await esbuild.build({
    absWorkingDir: ROOT,
    stdin: {
      contents: [
        `export { startJob, stopJob, readJob } from "./src/lib/jobs/client.ts";`,
        `export { transcriptJob } from "./src/lib/jobs/other-jobs.ts";`,
        `export { STATE_FILE, readJson } from "./src/lib/jobs/files.ts";`,
        `export { LOCAL_TRANSCRIPT_NOTE, NO_SPEECH_MESSAGE } from "./src/lib/local-transcript.ts";`,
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

// The worker under a sandbox that lets it, and every tool it starts, reach localhost only.
const SANDBOX =
  '(version 1)(allow default)(deny network*)(allow network* (remote ip "localhost:*"))(allow network* (local ip "localhost:*"))';
function sandboxedNode() {
  const wrapper = path.join(scratch, "sandboxed-node.sh");
  fs.writeFileSync(
    wrapper,
    `#!/bin/sh\nexec /usr/bin/sandbox-exec -p '${SANDBOX}' ${JSON.stringify(process.execPath)} "$@"\n`,
    { mode: 0o755 },
  );
  return wrapper;
}

// ---------------------------------------------------------------------------------------------------------------
// The recordings and the server

function makeMedia() {
  const dir = path.join(scratch, "media");
  fs.mkdirSync(dir);
  const spoken =
    "Hello. This is a short talk about desert ants. They find their way home by counting their steps. Thank you for listening.";
  const aiff = path.join(dir, "talk.aiff");
  const run = (cmd, args) => {
    const r = spawnSync(cmd, args, { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr}`);
  };
  run("/usr/bin/say", ["-o", aiff, spoken]);
  // A video file: a still picture and the spoken recording, then the same picture with silence.
  run(TOOLS.ffmpegPath, [
    ...["-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:r=10", "-i", aiff],
    ...["-shortest", "-c:v", "libx264", "-c:a", "aac", path.join(dir, "talk.mp4")],
  ]);
  run(TOOLS.ffmpegPath, [
    ...["-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x240:r=10"],
    ...["-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "6", "-c:v", "libx264", "-c:a", "aac"],
    path.join(dir, "silence.mp4"),
  ]);
  return {
    spoken,
    talk: fs.readFileSync(path.join(dir, "talk.mp4")),
    silence: fs.readFileSync(path.join(dir, "silence.mp4")),
  };
}

const requests = [];
let port = 0;
let media;
/** Pages by path: a title, the file it names, the length its JSON-LD says, how slowly the file is sent. */
const pages = new Map();

function handle(req, res) {
  const name = (req.url ?? "/").split("?")[0];
  requests.push({ at: Date.now(), method: req.method, path: name });
  const page = pages.get(name);
  if (page) {
    const ld = {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: page.title,
      description: "A recording made for this check.",
      duration: page.duration,
      uploadDate: "2026-12-21",
      contentUrl: `http://127.0.0.1:${port}${page.file}`,
    };
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(
      `<!doctype html><html><head><title>${page.title}</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><h1>${page.title}</h1></body></html>`,
    );
  }
  const file = {
    "/talk.mp4": media.talk,
    "/slow.mp4": media.talk,
    "/long.mp4": media.talk,
    "/silence.mp4": media.silence,
  }[name];
  if (!file) {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { "content-type": "video/mp4", "content-length": file.length, "accept-ranges": "none" });
  if (req.method === "HEAD") return res.end();
  if (name !== "/slow.mp4") return res.end(file);
  // 1 KB every 250 ms: the download takes about a minute, long enough to be stopped in.
  let at = 0;
  const pump = () => {
    if (res.destroyed) return;
    if (at >= file.length) return res.end();
    res.write(file.subarray(at, at + 1024));
    at += 1024;
    setTimeout(pump, 250);
  };
  pump();
}
const server = http.createServer(handle);

// ---------------------------------------------------------------------------------------------------------------
// The checks

function context(m, number, execPath) {
  const base = path.join(scratch, `c${number}`);
  const jobsRoot = path.join(base, "jobs");
  const out = path.join(base, "Downloads");
  fs.mkdirSync(jobsRoot, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const env = { jobsRoot, workerPath: WORKER, execPath, maxAtOnce: 3 };
  const job = (url, maxSeconds = 4 * 3600) => ({
    ...m.transcriptJob({
      init: { kind: "transcript", url, folder: out, format: "Plain text" },
      language: "en",
      tools: TOOLS,
      local: { desertantPath: DESERTANT, maxSeconds },
    }),
    notify: false,
  });
  const result = (dir, ms) => until(`result of ${path.basename(dir).slice(0, 8)}`, () => m.readJob(dir)?.result, ms);
  return { base, jobsRoot, out, env, job, result };
}

/** Files in the job folder that hold audio, a part of it, the converted file or the work folder. */
const audioLeft = (dir) =>
  fs
    .readdirSync(dir, { recursive: true })
    .map(String)
    .filter((name) => /audio\.|speech\.m4a|local-transcript|\.part$/.test(name));
const mediaRequests = (from, file) => requests.filter((r) => r.at >= from && r.path === file).length;
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const outcomeText = (outcome) =>
  outcome.ok ? `saved ${path.basename(outcome.value.filePath)}` : `${outcome.error.name}: ${outcome.error.message}`;

const checks = {
  1: [
    "a spoken recording is transcribed, with the note line and the spoken words",
    async (m, c) => {
      pages.set("/talk", { title: "Desert Ants", file: "/talk.mp4", duration: "PT0M10S" });
      const from = Date.now();
      const { dir } = await m.startJob(c.env, c.job(`http://127.0.0.1:${port}/talk`));
      const result = await c.result(dir);
      const filePath = result.outcome.ok ? result.outcome.value.filePath : undefined;
      const text = filePath ? fs.readFileSync(filePath, "utf8") : "";
      const lines = text.split("\n");
      const words = ["desert ants", "counting", "steps"].filter((w) => text.toLowerCase().includes(w));
      if (text) say(`  transcript:\n${text.replace(/^/gm, "    | ")}`);
      return [
        [result.outcome.ok && result.outcome.value.local === true, outcomeText(result.outcome)],
        [lines[0] === m.LOCAL_TRANSCRIPT_NOTE && lines[1] === "", `first line: ${lines[0]}`],
        [words.length === 3, `spoken words found: ${words.join(", ") || "none"}`],
        [result.snapshot.format === "Plain text · transcribed locally", `history format: ${result.snapshot.format}`],
        [audioLeft(dir).length === 0, `audio left in the job folder: ${audioLeft(dir).join(", ") || "none"}`],
        // The details read and the caption run read the page; the audio run is handed those details
        // (--load-info-json) and asks only for the file.
        [mediaRequests(from, "/talk") === 2, `${mediaRequests(from, "/talk")} request(s) for the page`],
        [
          fs.readdirSync(c.out).length === 1,
          `download folder holds: ${fs.readdirSync(c.out).join(", ")}; ${mediaRequests(from, "/talk.mp4")} request(s) for the video file`,
        ],
      ];
    },
  ],
  2: [
    "a silent recording ends in the no-speech failure",
    async (m, c) => {
      pages.set("/silence", { title: "Quiet", file: "/silence.mp4", duration: "PT0M6S" });
      const { dir } = await m.startJob(c.env, c.job(`http://127.0.0.1:${port}/silence`));
      const result = await c.result(dir);
      const { outcome } = result;
      return [
        [
          !outcome.ok && outcome.error.step === "speech" && outcome.error.message === m.NO_SPEECH_MESSAGE,
          outcomeText(outcome),
        ],
        [fs.readdirSync(c.out).length === 0, `download folder holds: ${fs.readdirSync(c.out).join(", ") || "nothing"}`],
        [audioLeft(dir).length === 0, `audio left in the job folder: ${audioLeft(dir).join(", ") || "none"}`],
      ];
    },
  ],
  3: [
    "a stop during the audio download leaves nothing and ends yt-dlp",
    async (m, c) => {
      pages.set("/slow", { title: "Slow Talk", file: "/slow.mp4", duration: "PT0M10S" });
      const { dir } = await m.startJob(c.env, c.job(`http://127.0.0.1:${port}/slow`));
      const state = await until("the audio download", () => {
        const s = m.readJson(path.join(dir, m.STATE_FILE));
        return s &&
          /downloading the audio/.test(s.snapshot.detail ?? "") &&
          s.children.length > 0 &&
          s.cleanup.destinations.length > 0
          ? s
          : undefined;
      });
      const pid = state.children.at(-1).pid;
      await sleep(1500);
      const partBefore = audioLeft(dir);
      say(`  stopping; in the job folder: ${partBefore.join(", ")}`);
      const result = await m.stopJob(dir);
      await sleep(500);
      return [
        [!result.outcome.ok && result.outcome.error.name === "AbortError", outcomeText(result.outcome)],
        [partBefore.some((name) => name.endsWith(".part")), `a part was being written: ${partBefore.join(", ")}`],
        [!alive(pid), `yt-dlp (pid ${pid}) ${alive(pid) ? "still runs" : "has ended"}`],
        [audioLeft(dir).length === 0, `audio left in the job folder: ${audioLeft(dir).join(", ") || "none"}`],
        [fs.readdirSync(c.out).length === 0, `download folder holds: ${fs.readdirSync(c.out).join(", ") || "nothing"}`],
      ];
    },
  ],
  4: [
    "a video longer than the cap is refused before its audio is asked for",
    async (m, c) => {
      pages.set("/long", { title: "Long Talk", file: "/long.mp4", duration: "PT5H" });
      const from = Date.now();
      const { dir } = await m.startJob(c.env, c.job(`http://127.0.0.1:${port}/long`));
      const result = await c.result(dir);
      const { outcome } = result;
      // yt-dlp's page reader looks at the file it names while it reads the details (once for the details, once for the
      // caption run); an audio download would be a third request.
      const asked = mediaRequests(from, "/long.mp4");
      return [
        [!outcome.ok && outcome.error.step === "cap", outcomeText(outcome)],
        [asked <= 2, `${asked} request(s) for the video file, all from reading its details`],
        [audioLeft(dir).length === 0, `audio left in the job folder: ${audioLeft(dir).join(", ") || "none"}`],
      ];
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------

async function probeReal(m) {
  const c = context(m, "url", process.execPath);
  say(`real probe: ${realUrl}`);
  const { dir } = await m.startJob(c.env, c.job(realUrl));
  let last = "";
  const result = await until(
    "the result",
    () => {
      const s = m.readJson(path.join(dir, m.STATE_FILE));
      const detail = s?.snapshot?.detail ?? "";
      if (detail && detail !== last) say(`  ${(last = detail)}`);
      return m.readJob(dir)?.result;
    },
    3 * 60 * 60 * 1000,
    500,
  );
  say(`outcome: ${outcomeText(result.outcome)}`);
  if (result.outcome.ok) {
    const text = fs.readFileSync(result.outcome.value.filePath, "utf8");
    console.log(`transcribed locally: ${result.outcome.value.local === true ? "yes" : "no (captions)"}`);
    console.log(text.split("\n").slice(0, 12).join("\n"));
    console.log(`file: ${result.outcome.value.filePath}`);
  }
  console.log(`audio left in the job folder: ${audioLeft(dir).join(", ") || "none"}`);
  return result.outcome.ok;
}

let failed = 0;
try {
  const m = await loadModules();
  if (realUrl) {
    if (!(await probeReal(m))) failed++;
  } else {
    media = makeMedia();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;
    say(`server on 127.0.0.1:${port}; spoken text: "${media.spoken}"`);
    const execPath = sandboxedNode();
    for (const number of only) {
      const [title, run] = checks[number];
      say(`${number}  ${title}`);
      let rows;
      try {
        rows = await run(m, context(m, number, execPath));
      } catch (error) {
        rows = [[false, `threw: ${error instanceof Error ? error.message : String(error)}`]];
      }
      for (const [ok, text] of rows) {
        if (!ok) failed++;
        console.log(`   ${ok ? "ok  " : "FAIL"} ${text}`);
      }
    }
    const elsewhere = requests.filter((r) => !r.path.startsWith("/")).length;
    say(`requests to this server: ${requests.length}${elsewhere ? `, ${elsewhere} odd` : ""}`);
  }
} finally {
  server.close();
  if (keep) say(`kept ${scratch}`);
  else fs.rmSync(scratch, { recursive: true, force: true });
}
say(failed === 0 ? "all checks passed" : `${failed} check(s) failed`);
process.exit(failed === 0 ? 0 : 1);
