// A terminal check of Pick Items with the real gallery-dl and the built worker (assets/download-worker.cjs). It is not
// part of the test suite and is run by hand.
//
//   node tests/manual/gallery-pick-check.mjs [--gallery-dl=<path>] [--only=1,2,3,4,5] [--keep]
//
// It never touches a real site. A server it starts on 127.0.0.1 serves a page with eight <img> tags, each pointing at
// a distinct tiny PNG on the same server, read by gallery-dl's generic extractor (`generic:http://127.0.0.1/gallery`).
// That extractor's link pattern takes no port, so the server is also gallery-dl's proxy: a gallery-dl config in the
// scratch folder sets `extractor.proxy` to it, and every request of every run (the worker's included) goes there and
// nowhere else. The server answers only requests for host 127.0.0.1 and logs each one; a request for any other host
// is refused and fails the check.
//
//   1  listing: the extension's listing (`listGallery`, which runs `buildGalleryListArgs` and reads the output with
//      `parseGalleryListing`) returns the page's files in page order, numbered from 1, and stops at the limit (5 of
//      8, marked cut); with a limit above 8 it lists all eight, not cut. Listing fetches no picture.
//   2  download: the extension's arguments for a pick of [2, 4, 5] (`buildGalleryArgs` with the default limits) save
//      exactly those three files (compared by SHA-256 with what the server serves), nothing else, and only those three
//      pictures are requested.
//   3  worker: the same pick as a gallery job started through the built worker (`startJob`, as a command starts one)
//      reports 3 files, and the folder holds exactly those three.
//   4  `--chapter-filter False`: the installed gallery-dl takes it without a warning or an error on stderr (and the
//      check would see one: an unknown option is reported).
//   5  a file filter in a config of the person's (given with -c, letting nothing through): the listing and the pick
//      carry `--filter True`, which stands in for it on both runs, so all files are listed and the pick saves the
//      pictures listed at its positions.
//
// Scenarios 1 and 2 also check that the listing and the pick both carry `--filter True` (with a file filter set,
// gallery-dl counts file by file instead of letting the extractor skip ahead for a range above 1) and that gallery-dl
// takes it with nothing on stderr. The skip itself cannot be shown here: the generic extractor has no skip_files.
//
// Before anything that requests, a run that makes no request (`-v --config-status`) proves that gallery-dl reads the
// scratch config with the proxy and no other; otherwise the script stops there.
//
// gallery-dl is taken from --gallery-dl= (or TD_GALLERY_DL), else from PATH. HOME, XDG_CONFIG_HOME, XDG_CACHE_HOME,
// USERPROFILE and APPDATA point into the scratch folder, so the person's own gallery-dl configuration is never read
// (`gallery-dl -v` shows which files it read). Everything goes into one folder under the system temp dir, removed at
// the end with any process still running from it (unless --keep). Exits 1 when a check fails.

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKER = path.join(ROOT, "assets/download-worker.cjs");
const PICTURES = 8;
const PAGE = "generic:http://127.0.0.1/gallery";

const argv = process.argv.slice(2);
function flag(name) {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
}
const unknown = argv.filter(
  (a) => !["gallery-dl", "only", "keep"].some((k) => a === `--${k}` || a.startsWith(`--${k}=`)),
);
if (unknown.length > 0) {
  console.error("usage: node tests/manual/gallery-pick-check.mjs [--gallery-dl=<path>] [--only=1,2,3,4,5] [--keep]");
  process.exit(2);
}
const keep = flag("keep") === true;
const only = typeof flag("only") === "string" ? flag("only").split(",").map(Number) : [1, 2, 3, 4, 5];

function which(tool) {
  const run = spawnSync("which", [tool], { encoding: "utf8" });
  return run.status === 0 ? run.stdout.trim() : undefined;
}
const galleryDl =
  typeof flag("gallery-dl") === "string" ? flag("gallery-dl") : (process.env.TD_GALLERY_DL ?? which("gallery-dl"));
if (!galleryDl) {
  console.error("gallery-dl not found: give its path with --gallery-dl= or TD_GALLERY_DL");
  process.exit(2);
}
if (!fs.existsSync(WORKER)) {
  console.error(`no built worker at ${WORKER}: run npm run build-worker`);
  process.exit(2);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "td-gallery-pick-check-"));
// gallery-dl reads /etc/gallery-dl.conf, $XDG_CONFIG_HOME/gallery-dl/config.json, ~/.config/gallery-dl/config.json
// and ~/.gallery-dl.conf (on Windows under %APPDATA% and %USERPROFILE%): all but the first now lie in the scratch
// folder, which holds only the proxy config written below. Its cache goes there too.
const realHome = os.homedir();
const home = path.join(scratch, "home");
const xdg = path.join(scratch, "xdg");
for (const dir of [home, xdg, path.join(scratch, "cache"), path.join(home, "AppData")]) {
  fs.mkdirSync(dir, { recursive: true });
}
process.env.HOME = home;
process.env.XDG_CONFIG_HOME = xdg;
process.env.XDG_CACHE_HOME = path.join(scratch, "cache");
process.env.USERPROFILE = home;
process.env.APPDATA = path.join(home, "AppData");
for (const name of ["http_proxy", "https_proxy", "all_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"]) {
  delete process.env[name];
}

const results = [];
function check(group, ok, text) {
  results.push({ group, ok: Boolean(ok), text });
  console.log(`  ${ok ? "ok  " : "FAIL"} ${text}`);
  return Boolean(ok);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/**
 * Run gallery-dl without blocking: the server it asks runs in this process, so a `spawnSync` would leave its requests
 * unanswered until the run timed out.
 */
function runTool(args, ms = 120_000) {
  return new Promise((resolve) => {
    const child = spawn(galleryDl, args, { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (data) => (stdout += data));
    child.stderr.on("data", (data) => (stderr += data));
    const timer = setTimeout(() => child.kill("SIGKILL"), ms);
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}
const sha = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

/** The modules the commands use, bundled with @raycast/api replaced by the test stub (as vitest does). */
async function loadModules() {
  const outfile = path.join(scratch, "modules.mjs");
  await esbuild.build({
    absWorkingDir: ROOT,
    stdin: {
      contents: [
        `export { startJob, readJob } from "./src/lib/jobs/client.ts";`,
        `export { galleryJob, galleryLoginHint } from "./src/lib/jobs/other-jobs.ts";`,
        `export { buildGalleryArgs } from "./src/lib/gallerydl.ts";`,
        `export { buildGalleryListArgs, parseGalleryListing, pickPositions } from "./src/lib/gallery-pick.ts";`,
        `export { listGallery } from "./src/lib/gallery-list.ts";`,
        `export { GALLERY_MAX_FILES, GALLERY_SLEEP } from "./src/lib/limit-constants.ts";`,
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
// The pictures and the server

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}
/** A real 2×2 RGB PNG of one colour: each picture its own colour, so each has its own bytes. */
function png(r, g, b) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.from([0, r, g, b, r, g, b]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat([row, row]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const pictures = Array.from({ length: PICTURES }, (_, i) => png(30 * i, 255 - 30 * i, (70 * i) % 256));
const pictureHash = pictures.map(sha);

async function startServer() {
  const log = [];
  const server = http.createServer((req, res) => {
    // As gallery-dl's proxy the server gets the whole URL (`GET http://127.0.0.1/gallery`); asked directly, the path.
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host ?? "invalid"}`);
    } catch {
      url = undefined;
    }
    const entry = { method: req.method, url: req.url, host: url?.hostname, path: url?.pathname };
    log.push(entry);
    if (req.method === "CONNECT" || !url || url.hostname !== "127.0.0.1") {
      entry.refused = true;
      res.statusCode = 403;
      return res.end();
    }
    if (url.pathname === "/gallery") {
      const tags = pictures.map((_, i) => `<img src="http://127.0.0.1/img/p${i + 1}.png" alt="picture ${i + 1}">`);
      res.setHeader("content-type", "text/html; charset=utf-8");
      return res.end(
        `<!doctype html><html><head><title>Test gallery</title></head><body>\n${tags.join("\n")}\n</body></html>`,
      );
    }
    const hit = /^\/img\/p(\d+)\.png$/.exec(url.pathname);
    const n = hit ? Number(hit[1]) : 0;
    if (n >= 1 && n <= PICTURES) {
      res.setHeader("content-type", "image/png");
      res.setHeader("content-length", String(pictures[n - 1].length));
      return res.end(pictures[n - 1]);
    }
    res.statusCode = 404;
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: server.address().port, log, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** Every file under `dir`, with its hash. */
function filesIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { recursive: true })
    .map((name) => path.join(dir, name))
    .filter((file) => fs.statSync(file).isFile())
    .map((file) => ({ file, hash: sha(fs.readFileSync(file)) }));
}

/** Which pictures (1-based) a set of files is, by content; 0 for a file that is none of them. */
const whichPictures = (files) => files.map((f) => pictureHash.indexOf(f.hash) + 1).sort((a, b) => a - b);
const picturesAsked = (log, from) =>
  log
    .slice(from)
    .map((entry) => /^\/img\/p(\d+)\.png$/.exec(entry.path ?? "")?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);

// ---------------------------------------------------------------------------------------------------------------
// 1  Listing

async function checkListing(m, server) {
  console.log("\n1  listing with the extension's arguments and parser");
  const g = 1;
  const options = { limit: 5, sleepRequest: m.GALLERY_SLEEP.request, idleMs: 60_000 };
  const listArgs = m.buildGalleryListArgs(PAGE, options);
  console.log(`    args: gallery-dl ${listArgs.join(" ")}`);
  check(g, hasPassAllFilter(listArgs), "the listing carries the pick's pass-all filter (--filter True)");
  const from = server.log.length;
  const { url, listing } = await m.listGallery(galleryDl, PAGE, options);
  console.log(
    `    limit 5: ${listing.items.map((item) => `${item.index}=${item.name}`).join(", ")}; cut: ${listing.truncated}`,
  );
  check(g, url === PAGE, "the link listed is the link given (no short link)");
  check(
    g,
    JSON.stringify(listing.items.map((item) => item.url)) ===
      JSON.stringify([1, 2, 3, 4, 5].map((n) => `http://127.0.0.1/img/p${n}.png`)),
    "limit 5: the first five pictures, in page order",
  );
  check(
    g,
    listing.items.every((item, i) => item.index === i + 1),
    "numbered 1 to 5",
  );
  check(
    g,
    listing.items.every((item) => item.kind === "image" && item.extension === "png"),
    "all read as PNG pictures",
  );
  check(g, listing.truncated === true, "marked as cut at the limit");
  check(g, listing.children === 0 && listing.error === undefined, "no linked galleries, no error");

  const all = await m.listGallery(galleryDl, PAGE, { ...options, limit: 20 });
  console.log(`    limit 20: ${all.listing.items.length} items; cut: ${all.listing.truncated}`);
  check(g, all.listing.items.length === PICTURES, `limit 20: all ${PICTURES} pictures listed`);
  check(g, all.listing.truncated === false, "limit 20: not marked as cut");
  check(g, picturesAsked(server.log, from).length === 0, "listing fetched no picture");
  // The same arguments run straight: gallery-dl takes the filter without a word on stderr.
  const raw = await runTool(listArgs);
  console.log(`    straight run: exit ${raw.status}; stderr: ${JSON.stringify(raw.stderr.trim())}`);
  check(
    g,
    raw.status === 0 && raw.stderr.trim() === "",
    "run straight, the listing's arguments give nothing on stderr",
  );
  const pages = server.log.slice(from).filter((entry) => entry.path === "/gallery").length;
  check(g, pages === 3, `one page request per listing (${pages} for three listings)`);
}

// ---------------------------------------------------------------------------------------------------------------
// 2  Download of a pick with the extension's arguments

const PICK = [5, 2, 4];
/** `--filter True` in a list of arguments. */
const hasPassAllFilter = (args) => args.some((a, i) => a === "--filter" && args[i + 1] === "True");
const limits = (m) => ({
  maxFiles: m.GALLERY_MAX_FILES,
  sleep: m.GALLERY_SLEEP.download,
  sleepRequest: m.GALLERY_SLEEP.request,
});

async function checkDownload(m, server) {
  console.log("\n2  download of a pick with the extension's arguments");
  const g = 2;
  const out = path.join(scratch, "download");
  const args = m.buildGalleryArgs({ url: PAGE, destination: out, ...limits(m), items: m.pickPositions(PICK) });
  console.log(`    args: gallery-dl ${args.join(" ")}`);
  check(g, hasPassAllFilter(args), "the pick carries the same pass-all filter as the listing (--filter True)");
  check(
    g,
    args.some((a, i) => a === "--chapter-filter" && args[i + 1] === "False"),
    "and leaves linked galleries out (--chapter-filter False)",
  );
  const unpicked = m.buildGalleryArgs({ url: PAGE, destination: out, ...limits(m) });
  check(g, !unpicked.includes("--filter"), "a download without a pick carries no filter");
  const from = server.log.length;
  const run = await runTool(args);
  const files = filesIn(out);
  console.log(`    exit ${run.status}; saved: ${files.map((f) => path.relative(out, f.file)).join(", ")}`);
  if (run.stderr.trim()) console.log(`    stderr: ${run.stderr.trim()}`);
  check(g, run.status === 0, "gallery-dl exited 0");
  check(g, run.stderr.trim() === "", "nothing on stderr: the filter and the range are taken without a warning");
  check(g, files.length === 3, `exactly three files saved (${files.length})`);
  check(
    g,
    JSON.stringify(whichPictures(files)) === "[2,4,5]",
    `they are pictures 2, 4 and 5 by content (${whichPictures(files)})`,
  );
  check(g, JSON.stringify(picturesAsked(server.log, from)) === "[2,4,5]", "only pictures 2, 4 and 5 were requested");
  check(
    g,
    run.stdout
      .trim()
      .split("\n")
      .filter((line) => line && !line.startsWith("#")).length === 3,
    "gallery-dl printed three saved paths",
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 3  The same pick through the built worker

async function until(what, fn, ms = 120_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`no ${what} within ${ms / 1000} s`);
    await sleep(100);
  }
}

async function checkWorker(m, server) {
  console.log("\n3  the same pick as a gallery job through the built worker");
  const g = 3;
  const out = path.join(scratch, "worker");
  fs.mkdirSync(out, { recursive: true });
  const env = { jobsRoot: path.join(scratch, "jobs"), workerPath: WORKER, execPath: process.execPath, maxAtOnce: null };
  const job = {
    ...m.galleryJob({
      init: { kind: "gallery", url: PAGE, folder: out },
      binaryPath: galleryDl,
      options: { url: PAGE, destination: out, ...limits(m), idleMs: 60_000, items: m.pickPositions(PICK) },
      titles: { done: "Gallery Downloaded", failed: "Download Failed" },
      loginHint: m.galleryLoginHint(undefined),
    }),
    notify: false,
  };
  const from = server.log.length;
  const { dir } = await m.startJob(env, job);
  const result = await until("the job's result", () => m.readJob(dir)?.result);
  const files = filesIn(out);
  console.log(
    `    outcome: ${JSON.stringify(result.outcome)}; saved: ${files.map((f) => path.relative(out, f.file)).join(", ")}`,
  );
  check(g, result.outcome.ok && result.outcome.value.files === 3, "the job reports 3 files");
  check(g, result.savedCount === 3, `saved count 3 (${result.savedCount})`);
  check(
    g,
    JSON.stringify(whichPictures(files)) === "[2,4,5]",
    `the folder holds pictures 2, 4 and 5 only (${whichPictures(files)})`,
  );
  check(g, JSON.stringify(picturesAsked(server.log, from)) === "[2,4,5]", "only pictures 2, 4 and 5 were requested");
}

// ---------------------------------------------------------------------------------------------------------------
// 4  --chapter-filter False

async function checkChildFilter() {
  console.log("\n4  this gallery-dl takes --chapter-filter False");
  const g = 4;
  const out = path.join(scratch, "child-filter");
  const run = await runTool(["-d", out, "--range", "1", "--chapter-filter", "False", PAGE], 60_000);
  console.log(`    exit ${run.status}; stderr: ${JSON.stringify(run.stderr.trim())}`);
  check(g, run.status === 0, "exit 0");
  check(g, run.stderr.trim() === "", "nothing on stderr: no warning, no error");
  check(g, filesIn(out).length === 1, "and it saved the one file asked for");
  // The check above would see a complaint: an option gallery-dl does not know is reported on stderr.
  const bad = await runTool(["--no-such-option-here", PAGE]);
  check(
    g,
    bad.status !== 0 && /no-such-option-here/.test(bad.stderr),
    "an unknown option is reported (the check can fail)",
  );
}

// ---------------------------------------------------------------------------------------------------------------
// 5  The pick's filter stands in for a filter of the person's own config, on the listing and the download alike

async function checkOwnFilter(m) {
  console.log("\n5  a file filter in the person's config: the pick's --filter True stands in for it on both runs");
  const g = 5;
  // A second config file with a filter that lets nothing through, for the generic extractor only. Given with `-c`,
  // as the person's own config would be read; it holds no proxy, so the scratch config's proxy still applies.
  const extra = path.join(scratch, "own-filter.json");
  fs.writeFileSync(extra, JSON.stringify({ extractor: { generic: { "image-filter": "False" } } }, null, 2));
  const listArgs = m.buildGalleryListArgs(PAGE, { limit: 20, sleepRequest: m.GALLERY_SLEEP.request });
  const without = listArgs.filter((a, i) => !(a === "--filter" || listArgs[i - 1] === "--filter"));
  const count = (run) => {
    try {
      return JSON.parse(run.stdout).filter((record) => record[0] === 3).length;
    } catch {
      return -1;
    }
  };
  const own = await runTool(["-c", extra, ...without]);
  const ours = await runTool(["-c", extra, ...listArgs]);
  console.log(`    listing with the own filter alone: ${count(own)} files; with --filter True as well: ${count(ours)}`);
  check(g, count(own) === 0, "the own filter alone lets no file through (the config is read)");
  check(g, count(ours) === PICTURES && ours.stderr.trim() === "", `with the pick's filter all ${PICTURES} are listed`);
  const out = path.join(scratch, "own-filter");
  const args = m.buildGalleryArgs({ url: PAGE, destination: out, ...limits(m), items: m.pickPositions(PICK) });
  const run = await runTool(["-c", extra, ...args]);
  const files = filesIn(out);
  check(
    g,
    run.status === 0 && JSON.stringify(whichPictures(files)) === "[2,4,5]",
    `and the pick saves pictures 2, 4 and 5 as listed (${whichPictures(files)})`,
  );
}

// ---------------------------------------------------------------------------------------------------------------

let server;
let exitCode = 0;
try {
  console.log(`scratch=${scratch}`);
  const version = spawnSync(galleryDl, ["--version"], { encoding: "utf8" }).stdout.trim();
  console.log(`gallery-dl: ${galleryDl} ${version}`);
  server = await startServer();
  const config = path.join(xdg, "gallery-dl", "config.json");
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, JSON.stringify({ extractor: { proxy: `http://127.0.0.1:${server.port}` } }, null, 2));
  console.log(`server and proxy: http://127.0.0.1:${server.port}`);
  // Before anything that requests: prove that gallery-dl reads the scratch config, which holds the proxy, with a run
  // that makes no request. `--config-status` takes no link; gallery-dl answers it (`config.status`) and returns
  // before any extractor exists. Without the proxy the page's link would go to 127.0.0.1:80, which may be some other
  // local service, so the script stops here unless this run shows the scratch config read and valid, and nothing
  // else.
  const status = await runTool(["-v", "--config-status"], 30_000);
  const statusLines = status.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // `<path padded> : <status>`, the status empty for a file that does not exist.
      const hit = /^(.*?)\s+:(?:\s+(.*))?$/.exec(line);
      return hit ? { file: hit[1], state: (hit[2] ?? "").trim() } : { file: line, state: "?" };
    });
  for (const line of statusLines) console.log(`    config: ${line.file} ${line.state ? `(${line.state})` : "(none)"}`);
  const loaded = statusLines.filter((line) => line.state);
  const proven = [
    check(0, status.status === 0, `gallery-dl --config-status ran (exit ${status.status})`),
    check(
      0,
      loaded.length === 1 && path.resolve(loaded[0].file) === path.resolve(config) && loaded[0].state === "OK",
      `the only config it finds is the scratch one, read as valid (${loaded.map((l) => `${l.file}: ${l.state}`).join(", ") || "none"})`,
    ),
    check(
      0,
      statusLines.every((line) => !line.state || !path.resolve(line.file).startsWith(realHome + path.sep)),
      `no config under the real home ${realHome} is read`,
    ),
    check(
      0,
      JSON.parse(fs.readFileSync(config, "utf8")).extractor?.proxy === `http://127.0.0.1:${server.port}`,
      "the scratch config sets the local server as proxy",
    ),
    check(0, server.log.length === 0, "that run asked nothing of the server (it makes no request)"),
  ].every(Boolean);
  if (!proven) throw new Error("the scratch config is not proven to be read: nothing that requests is run");
  // Which configuration files this gallery-dl reads, from its debug header: only the scratch one. The run lists one
  // file of the local page (through the local proxy, now proven read) and saves nothing.
  const configLine = (await runTool(["-v", "-j", "--range", "1", PAGE])).stderr
    .split("\n")
    .find((line) => /Configuration Files/.test(line));
  console.log(`    ${configLine?.trim() ?? "(no config line)"}`);
  // gallery-dl names the file by its pattern (`${XDG_CONFIG_HOME}/…`); the one it means is the scratch one written above.
  const read = /Configuration Files \[(.*)\]/.exec(configLine ?? "")?.[1] ?? "";
  check(
    0,
    read === "'${XDG_CONFIG_HOME}/gallery-dl/config.json'" &&
      process.env.XDG_CONFIG_HOME === xdg &&
      fs.existsSync(config),
    `gallery-dl reads only the scratch config (${read}, XDG_CONFIG_HOME=${xdg}; real home ${realHome} not read)`,
  );
  check(
    0,
    server.log.length > 0 && server.log.every((entry) => entry.host === "127.0.0.1"),
    "its request came to the local server",
  );
  const m = await loadModules();
  if (only.includes(1)) await checkListing(m, server);
  if (only.includes(2)) await checkDownload(m, server);
  if (only.includes(3)) await checkWorker(m, server);
  if (only.includes(4)) await checkChildFilter();
  if (only.includes(5)) await checkOwnFilter(m);
  const refused = server.log.filter((entry) => entry.refused);
  check(0, refused.length === 0, `no request for any host but 127.0.0.1 (${server.log.length} requests in all)`);
  for (const entry of refused) console.log(`    refused: ${entry.method} ${entry.url}`);
} catch (error) {
  console.error(`check error: ${error.stack ?? error.message}`);
  exitCode = 1;
} finally {
  await server?.close();
}

console.log("\n=== summary ===");
for (const group of [0, 1, 2, 3, 4, 5].filter((n) => n === 0 || only.includes(n))) {
  const mine = results.filter((r) => r.group === group);
  const failed = mine.filter((r) => !r.ok);
  if (mine.length === 0 || failed.length > 0) exitCode = 1;
  const name = group === 0 ? "setup" : String(group);
  console.log(
    `${failed.length === 0 && mine.length > 0 ? "PASS" : "FAIL"}  ${name}: ${mine.length - failed.length}/${mine.length} checks`,
  );
  for (const f of failed) console.log(`        failed: ${f.text}`);
}
await sleep(300);
spawnSync("pkill", ["-KILL", "-f", scratch]);
if (keep) console.log(`kept ${scratch}`);
else {
  fs.rmSync(scratch, { recursive: true, force: true });
  console.log(`removed ${scratch}`);
}
process.exit(exitCode);
