// A terminal check of direct file downloads through the built worker (assets/download-worker.cjs), driven by the
// client's own code (`startJob`, `pauseJob`, `resumeJob`, `stopJob`, `queueBatch` with `batchJob`), bundled with
// @raycast/api replaced by the test stub as queue-check.mjs does. It is not part of the test suite and is run by hand:
//
//   node tests/manual/files-check.mjs [--only=1,2,…] [--rate=<MB/s>] [--keep]
//
// It never touches a real site. Its files are random bytes served by an HTTP server it starts on 127.0.0.1, throttled
// to --rate MB/s (default 1), with Range and ETag support, logging every request's Range and If-Range headers.
//
// The shipped guard refuses 127.0.0.1, as it must. So the workers this check starts are given a preload (through
// NODE_OPTIONS, which only these child processes get) that lets exactly 127.0.0.1 through `isBlockedAddress` and makes
// every host name lookup fail: the guard itself is unchanged, and no worker can reach anything but this server.
//
//   1  a whole file, by SHA-256
//   2  pause at about a third, then resume: the second request asks for Range from the part's size, the hash matches
//   3  a connection cut mid-transfer is continued by itself
//   4  a server that stays down: the job ends paused with the reason "interrupted" and the part kept (after the
//      waits of 2, 5, 15, 30 and 60 s, so this takes two minutes); a resume after the server is back completes it
//   5  a file that changed between pause and resume starts over and ends as the new file
//   6  stop removes the part
//   7  a range of three through the batch path saves three files, one after another
//   8  a file that changed between pause and resume on a server that ignores If-Range (it honours Range and sends
//      the rest of the new version): the download starts over and ends as the new file, never a mix of the two
//
// Everything goes into one folder under the system temp dir, removed at the end (unless --keep). Exits 1 on a failure.

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKER = path.join(ROOT, "assets/download-worker.cjs");

const argv = process.argv.slice(2);
const flag = (name) => {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};
const unknown = argv.filter((a) => !["only", "rate", "keep"].some((k) => a === `--${k}` || a.startsWith(`--${k}=`)));
if (unknown.length > 0) {
  console.error("usage: node tests/manual/files-check.mjs [--only=1,2,…] [--rate=<MB/s>] [--keep]");
  process.exit(2);
}
const keep = flag("keep") === true;
const only = typeof flag("only") === "string" ? flag("only").split(",").map(Number) : [1, 2, 3, 4, 5, 6, 7, 8];
const rate = Number(flag("rate") ?? 1) * 1024 * 1024;
if (!fs.existsSync(WORKER)) {
  console.error(`no built worker at ${WORKER}: run npm run build-worker`);
  process.exit(2);
}

const t0 = Date.now();
const say = (...parts) => console.log(`t+${((Date.now() - t0) / 1000).toFixed(1)}s`, ...parts);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");
const short = (hash) => hash.slice(0, 12);

async function until(what, fn, ms = 240_000, every = 100) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`no ${what} within ${ms / 1000} s`);
    await sleep(every);
  }
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "files-check-"));

// ---------------------------------------------------------------------------------------------------------------
// The preload for the workers this check starts (see the top of this file).

const preload = path.join(scratch, "local-only.cjs");
fs.writeFileSync(
  preload,
  `const net = require("node:net");
const dns = require("node:dns");
const check = net.BlockList.prototype.check;
net.BlockList.prototype.check = function (address, type) {
  return address === "127.0.0.1" ? false : check.call(this, address, type);
};
const refuse = () => Object.assign(new Error("files-check: no lookups"), { code: "ENOTFOUND" });
dns.lookup = (_h, _o, cb) => (typeof _o === "function" ? _o : cb)(refuse());
dns.promises.lookup = async () => { throw refuse(); };
`,
);
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ""} --require ${JSON.stringify(preload)}`.trim();

// ---------------------------------------------------------------------------------------------------------------
// The client modules, bundled as a command runs them.

async function loadModules() {
  const outfile = path.join(scratch, "modules.mjs");
  await esbuild.build({
    absWorkingDir: ROOT,
    stdin: {
      contents: [
        `export { startJob, stopJob, pauseJob, resumeJob, readJob, listJobs, jobLiveness } from "./src/lib/jobs/client.ts";`,
        `export { fileJob } from "./src/lib/jobs/other-jobs.ts";`,
        `export { batchJob, batchTag, queueBatch } from "./src/lib/jobs/batch-jobs.ts";`,
        `export { classify, expandLinks } from "./src/lib/batch.ts";`,
        `export { PAUSED_FILE, STATE_FILE, readJson } from "./src/lib/jobs/files.ts";`,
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
// The server: files by path, throttled, with Range and ETag; it can cut one transfer, and be taken down and back.

const files = new Map();
const log = [];
let active = 0;
let mostActive = 0;
let cutNext = undefined;

function handle(req, res) {
  const name = decodeURIComponent((req.url ?? "/").split("?")[0]);
  log.push({ at: Date.now(), path: name, range: req.headers.range, ifRange: req.headers["if-range"] });
  const file = files.get(name);
  if (!file) {
    res.writeHead(404);
    return res.end();
  }
  const m = /^bytes=(\d+)-$/.exec(String(req.headers.range ?? ""));
  const fits = file.ignoreIfRange || !req.headers["if-range"] || req.headers["if-range"] === file.etag;
  const start = m && fits ? Number(m[1]) : 0;
  if (start >= file.body.length && start > 0) {
    res.writeHead(416, { "content-range": `bytes */${file.body.length}` });
    return res.end();
  }
  const body = file.body.subarray(start);
  res.writeHead(start > 0 || (m && fits) ? 206 : 200, {
    "content-type": "application/octet-stream",
    "content-length": body.length,
    etag: file.etag,
    "accept-ranges": "bytes",
    ...(start > 0 || (m && fits)
      ? { "content-range": `bytes ${start}-${file.body.length - 1}/${file.body.length}` }
      : {}),
  });
  const cut = cutNext;
  cutNext = undefined;
  active++;
  mostActive = Math.max(mostActive, active);
  let at = 0;
  const step = Math.max(1024, Math.round(rate / 20));
  const done = () => {
    active--;
  };
  res.on("close", done);
  const pump = () => {
    if (res.destroyed) return;
    if (cut !== undefined && at >= cut) return res.socket?.destroy();
    if (at >= body.length) return res.end();
    const end = Math.min(body.length, at + step, cut ?? Infinity);
    res.write(body.subarray(at, end));
    at = end;
    setTimeout(pump, 50);
  };
  pump();
}

const server = http.createServer(handle);
let port = 0;
async function up() {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  port = server.address().port;
}
async function down() {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(() => resolve()));
}

function addFile(name, size, o = {}) {
  const body = crypto.randomBytes(size);
  files.set(name, { body, etag: `"${short(sha(body))}"`, ...o });
  return body;
}
const link = (name) => `http://127.0.0.1:${port}${name}`;

// ---------------------------------------------------------------------------------------------------------------
// The checks

function context(m, number) {
  const base = path.join(scratch, `c${number}`);
  const jobsRoot = path.join(base, "jobs");
  const out = path.join(base, "Downloads");
  fs.mkdirSync(jobsRoot, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  const env = { jobsRoot, workerPath: WORKER, execPath: process.execPath, maxAtOnce: 3 };
  const job = (url) => ({
    ...m.fileJob({
      init: { kind: "file", url, folder: out },
      titles: { done: "File Downloaded", failed: "Download Failed" },
    }),
    notify: false,
  });
  const result = (dir) => until(`result of ${path.basename(dir).slice(0, 8)}`, () => m.readJob(dir)?.result);
  const part = (name) => path.join(out, `${name}.part`);
  const size = (file) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;
  return { base, jobsRoot, out, env, job, result, part, size };
}

function savedHash(result) {
  const filePath = result?.outcome?.ok ? result.outcome.value.filePath : undefined;
  return filePath && fs.existsSync(filePath) ? sha(fs.readFileSync(filePath)) : undefined;
}

const checks = {
  1: [
    "a whole file, by SHA-256",
    async (m, c) => {
      const body = addFile("/c1/whole.bin", 2 * 1024 * 1024);
      const { dir } = await m.startJob(c.env, c.job(link("/c1/whole.bin")));
      const result = await c.result(dir);
      const got = savedHash(result);
      return [
        [got === sha(body), `saved ${short(got ?? "none")}, served ${short(sha(body))}`],
        [fs.readdirSync(c.out).join(",") === "whole.bin", `folder holds ${fs.readdirSync(c.out).join(", ")}`],
      ];
    },
  ],
  2: [
    "pause at about a third, then resume",
    async (m, c) => {
      const size = 6 * 1024 * 1024;
      const body = addFile("/c2/third.bin", size);
      const { dir } = await m.startJob(c.env, c.job(link("/c2/third.bin")));
      await until("a third", () => c.size(c.part("third.bin")) >= size / 3);
      const said = await m.pauseJob(dir);
      await sleep(1500);
      const kept = c.size(c.part("third.bin"));
      const requests = log.filter((r) => r.path === "/c2/third.bin").length;
      await m.resumeJob(c.env, dir);
      const result = await c.result(dir);
      const asks = log.filter((r) => r.path === "/c2/third.bin");
      const got = savedHash(result);
      return [
        [said === "paused", `pauseJob said ${said}, part kept at ${(kept / 1024 / 1024).toFixed(2)} MB`],
        [requests === 1, `${requests} request(s) while paused`],
        [
          asks[1]?.range === `bytes=${kept}-`,
          `the resumed request asked for ${asks[1]?.range} (If-Range ${asks[1]?.ifRange})`,
        ],
        [got === sha(body), `saved ${short(got ?? "none")}, served ${short(sha(body))}`],
      ];
    },
  ],
  3: [
    "a connection cut mid-transfer is continued by itself",
    async (m, c) => {
      const body = addFile("/c3/cut.bin", 3 * 1024 * 1024);
      cutNext = 1024 * 1024;
      const { dir } = await m.startJob(c.env, c.job(link("/c3/cut.bin")));
      const result = await c.result(dir);
      const asks = log.filter((r) => r.path === "/c3/cut.bin");
      const got = savedHash(result);
      return [
        [
          asks.length === 2 && /^bytes=\d+-$/.test(asks[1].range ?? ""),
          `requests: ${asks.map((a) => a.range ?? "whole").join(", ")}`,
        ],
        [got === sha(body), `saved ${short(got ?? "none")}, served ${short(sha(body))}`],
      ];
    },
  ],
  4: [
    "a server that stays down ends paused as interrupted; a resume completes it",
    async (m, c) => {
      const size = 4 * 1024 * 1024;
      const body = addFile("/c4/down.bin", size);
      const { dir } = await m.startJob(c.env, c.job(link("/c4/down.bin")));
      await until("a quarter", () => c.size(c.part("down.bin")) >= size / 4);
      say("  server down");
      await down();
      const marker = await until("the paused marker", () => m.readJson(path.join(dir, m.PAUSED_FILE)), 200_000, 250);
      const kept = c.size(c.part("down.bin"));
      const noResult = !m.readJob(dir)?.result;
      const liveness = await m.jobLiveness(m.readJob(dir));
      say("  server back");
      await up();
      await m.resumeJob(c.env, dir);
      const result = await c.result(dir);
      const got = savedHash(result);
      const last = log.filter((r) => r.path === "/c4/down.bin").at(-1);
      return [
        [marker.reason === "interrupted", `paused marker reason: ${marker.reason}`],
        [
          kept > 0 && noResult && liveness === "paused",
          `part kept at ${(kept / 1024 / 1024).toFixed(2)} MB, no result, reads as ${liveness}`,
        ],
        [last?.range === `bytes=${kept}-`, `the resume asked for ${last?.range}`],
        [got === sha(body), `saved ${short(got ?? "none")}, served ${short(sha(body))}`],
      ];
    },
  ],
  5: [
    "a file that changed between pause and resume starts over and ends as the new file",
    async (m, c) => {
      const size = 4 * 1024 * 1024;
      addFile("/c5/changes.bin", size);
      const { dir } = await m.startJob(c.env, c.job(link("/c5/changes.bin")));
      await until("a third", () => c.size(c.part("changes.bin")) >= size / 3);
      await m.pauseJob(dir);
      const newer = addFile("/c5/changes.bin", 3 * 1024 * 1024);
      await m.resumeJob(c.env, dir);
      const result = await c.result(dir);
      const asks = log.filter((r) => r.path === "/c5/changes.bin");
      const got = savedHash(result);
      return [
        [
          Boolean(asks[1]?.range && asks[1]?.ifRange),
          `resume sent ${asks[1]?.range} with If-Range ${asks[1]?.ifRange}`,
        ],
        [got === sha(newer), `saved ${short(got ?? "none")}, the new file is ${short(sha(newer))}`],
      ];
    },
  ],
  6: [
    "stop removes the part",
    async (m, c) => {
      addFile("/c6/stop.bin", 6 * 1024 * 1024);
      const { dir } = await m.startJob(c.env, c.job(link("/c6/stop.bin")));
      await until("some bytes", () => c.size(c.part("stop.bin")) > 512 * 1024);
      const result = await m.stopJob(dir);
      await sleep(500);
      const left = fs.readdirSync(c.out);
      return [
        [result.outcome?.error?.name === "AbortError", `result: ${result.outcome?.error?.name ?? "ok"}`],
        [left.length === 0, `folder holds ${left.length ? left.join(", ") : "nothing"}`],
      ];
    },
  ],
  7: [
    "a range of three through the batch path saves three files, one after another",
    async (m, c) => {
      const bodies = [1, 2, 3].map((n) => addFile(`/c7/scan${String(n).padStart(2, "0")}.bin.zip`, 1024 * 1024));
      const { links } = m.expandLinks([link("/c7/scan[01-03].bin.zip")], 20);
      const picked = links.map((url) => m.classify(url));
      const settings = {
        folder: c.out,
        markdownFolder: c.out,
        config: {
          videoMediaType: "video",
          videoQuality: "best",
          videoContainer: "mp4",
          audioFormat: "mp3",
          webpageSaveMode: "markdown",
        },
        webpage: { markdownImages: false, linkedFiles: false },
        tools: { ytdlp: "", ffmpeg: "", ffprobe: "", galleryDl: "", monolith: "" },
        idleMs: 60_000,
        extrasOf: () => ({}),
        galleryBrowser: { spec: "", label: "" },
        limits: true,
        gallery: {},
        archiveFor: () => undefined,
        notify: false,
      };
      mostActive = 0;
      const dirs = [];
      const report = await m.queueBatch(picked, {
        build: (l, rateCheck) =>
          m.batchJob({
            link: l,
            settings,
            media: "prefs",
            rateCheck,
            tag: m.batchTag({ id: "check", size: picked.length, site: l.site, settings }),
          }),
        reserve: async () => ({ allowed: true, session: "guest" }),
        start: async (job) => {
          const started = await m.startJob(c.env, job);
          dirs.push(started.dir);
          return started;
        },
        giveBack: async () => undefined,
        letGo: () => undefined,
        cap: 20,
      });
      const results = [];
      for (const dir of dirs) results.push(await c.result(dir));
      const hashes = results.map(savedHash);
      const asks = log.filter((r) => r.path.startsWith("/c7/"));
      const spans = asks.map((a) => a.at);
      return [
        [links.length === 3 && report.queued === 3, `${links.length} links listed, ${report.queued} queued`],
        [hashes.every((h, i) => h === sha(bodies[i])), `saved ${hashes.map((h) => short(h ?? "none")).join(", ")}`],
        [
          mostActive === 1,
          `at most ${mostActive} transfer(s) at once; requests at ${spans.map((t) => `+${((t - spans[0]) / 1000).toFixed(1)}s`).join(", ")}`,
        ],
      ];
    },
  ],
  8: [
    "a changed file on a server that ignores If-Range starts over and ends as the new file",
    async (m, c) => {
      const size = 4 * 1024 * 1024;
      const older = addFile("/c8/ignores.bin", size, { ignoreIfRange: true });
      const { dir } = await m.startJob(c.env, c.job(link("/c8/ignores.bin")));
      await until("a third", () => c.size(c.part("ignores.bin")) >= size / 3);
      await m.pauseJob(dir);
      // The same size, so only the ETag the 206 carries tells the versions apart.
      const newer = addFile("/c8/ignores.bin", size, { ignoreIfRange: true });
      await m.resumeJob(c.env, dir);
      const result = await c.result(dir);
      const asks = log.filter((r) => r.path === "/c8/ignores.bin");
      const got = savedHash(result);
      return [
        [
          Boolean(asks[1]?.range) && asks[2]?.range === undefined,
          `requests: ${asks.map((a) => a.range ?? "whole").join(", ")}`,
        ],
        [
          got === sha(newer),
          `saved ${short(got ?? "none")}, the new file is ${short(sha(newer))} (the old ${short(sha(older))})`,
        ],
      ];
    },
  ],
};

// ---------------------------------------------------------------------------------------------------------------

let exitCode = 0;
try {
  await up();
  const m = await loadModules();
  console.log(`server: http://127.0.0.1:${port} at ${(rate / 1024 / 1024).toFixed(1)} MB/s; scratch: ${scratch}`);
  for (const number of only) {
    const [title, run] = checks[number] ?? [];
    if (!run) continue;
    say(`${number}  ${title}`);
    let rows;
    try {
      rows = await run(m, context(m, number));
    } catch (error) {
      rows = [[false, `error: ${error.message}`]];
    }
    const pass = rows.every(([ok]) => ok);
    if (!pass) exitCode = 1;
    for (const [ok, text] of rows) console.log(`     ${ok ? "ok  " : "FAIL"} ${text}`);
    console.log(`   ${pass ? "PASS" : "FAIL"} ${number}  ${title}`);
    if (!server.listening) await up();
  }
} catch (error) {
  console.error(`check error: ${error.stack ?? error.message}`);
  exitCode = 1;
} finally {
  server.closeAllConnections();
  server.close();
  if (!keep) fs.rmSync(scratch, { recursive: true, force: true });
}
process.exit(exitCode);
