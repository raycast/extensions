// A terminal check of the file name template, the yt-dlp config preference and Copy Media URL with the real yt-dlp
// and ffmpeg and the built worker (assets/download-worker.cjs). It is not part of the test suite and is run by hand.
//
//   node tests/manual/names-check.mjs [--only=1,2,3] [--keep]
//
// It never touches a real site and never reads the user's own yt-dlp configuration:
//
//   1  templates: info files written here are fed to `yt-dlp --load-info-json … --print filename` (no network) with
//      the `-o` the extension builds. Every token renders, a missing field leaves no `NA` and no dangling separator,
//      a 300-character CJK title and a title full of `/`, `..`, `%` and control characters give one safe name in the
//      folder (no path, no leading dot) within 255 bytes with `.f137.webm.part`, the default template gives exactly
//      the name of the raw template the extension used before, and so do the playlist, dub and live variants. A long
//      uploader or site keeps its separator (` - `, `[ ]`) and a missing one leaves none; templates of only tokens a
//      site may not give (`{date}`, `{uploader} {site}`) are refused. A playlist's name ends with ` (id)` whether
//      the template has `{id}` at its start, in its middle (`{title}_{id}`) or at its end, and the playlist archive
//      (`pruneArchive`) keeps those videos and drops one whose id is only a word elsewhere in a name.
//   2  config: a test video made with ffmpeg is served from 127.0.0.1, and downloaded through the built worker
//      (`startJob`, as a command starts one) with `XDG_CONFIG_HOME` pointing at a temporary folder whose
//      yt-dlp/config says `--restrict-filenames`: ignored by default (the name keeps its spaces), applied with
//      `useConfig: true` (underscores). `yt-dlp -v` first shows which config files this yt-dlp reads there.
//   3  media URLs: `fetchMediaUrls` against the same server returns the URL served, for the extension's video and
//      audio choices, and fails cleanly (no URL in the error) for a path the server refuses with 429.
//   4  the cover of a custom name: a page served from 127.0.0.1 whose video has a poster, downloaded with
//      `{title}` and Video: Metadata (`--embed-thumbnail`) by `runVideoDownload`, beside pictures of the person's
//      with the names the cover would get: the cover is fetched into the download's own folder and embedded, the
//      pictures are untouched and nothing is left; a stop mid-download leaves nothing either; a pause keeps the
//      `.part` in that folder and the next run resumes it (a Range request); a cover ffmpeg cannot embed fails the
//      download and leaves the whole video in the download folder, no `.the-downloader-*` folder and the pictures as
//      they were; a second stop mid-download leaves nothing either.
//
// Tools are taken from --yt-dlp=, --ffmpeg= (or TD_YTDLP, TD_FFMPEG), else from PATH. Everything goes into one folder
// under the system temp dir, removed at the end with any process still running from it (unless --keep). Exits 1
// when a check fails.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORKER = path.join(ROOT, "assets/download-worker.cjs");

const argv = process.argv.slice(2);
function flag(name) {
  const hit = argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (hit === undefined) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
}
const keep = flag("keep") === true;
const only = typeof flag("only") === "string" ? flag("only").split(",").map(Number) : [1, 2, 3, 4];

function which(tool) {
  const run = spawnSync("which", [tool], { encoding: "utf8" });
  return run.status === 0 ? run.stdout.trim() : undefined;
}
const tools = {
  ytdlp: typeof flag("yt-dlp") === "string" ? flag("yt-dlp") : (process.env.TD_YTDLP ?? which("yt-dlp")),
  ffmpeg: typeof flag("ffmpeg") === "string" ? flag("ffmpeg") : (process.env.TD_FFMPEG ?? which("ffmpeg")),
};
for (const [name, where] of Object.entries(tools)) {
  if (!where) {
    console.error(`${name} not found: give its path with a flag or the environment (see the top of this file)`);
    process.exit(2);
  }
}
if (!fs.existsSync(WORKER)) {
  console.error(`no built worker at ${WORKER}: run npm run build-worker`);
  process.exit(2);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "td-names-check-"));
// yt-dlp reads its user config from $XDG_CONFIG_HOME (else ~/.config), and also from the home folder itself
// (`~/yt-dlp.conf`, and on Windows %APPDATA% and %USERPROFILE%): every run here, the worker's included, gets folders
// in the scratch folder for all of them, so the user's own config is never read. They hold no config until check 2
// writes one.
const realHome = os.homedir();
const xdg = path.join(scratch, "xdg");
const home = path.join(scratch, "home");
for (const dir of [xdg, home, path.join(home, "AppData")]) fs.mkdirSync(dir, { recursive: true });
process.env.XDG_CONFIG_HOME = xdg;
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.APPDATA = path.join(home, "AppData");

const results = [];
function check(group, ok, text) {
  results.push({ group, ok: Boolean(ok), text });
  console.log(`  ${ok ? "ok  " : "FAIL"} ${text}`);
  return Boolean(ok);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The modules the commands use, bundled with @raycast/api replaced by the test stub (as vitest does). */
async function loadModules() {
  const outfile = path.join(scratch, "modules.mjs");
  await esbuild.build({
    absWorkingDir: ROOT,
    stdin: {
      contents: [
        `export { startJob, readJob } from "./src/lib/jobs/client.ts";`,
        `export { videoJob } from "./src/lib/jobs/video-job.ts";`,
        `export { outputTemplateIn, playlistTemplateIn, suffixedTemplateIn, fetchMediaUrls, buildVideoDownloadArgs, runVideoDownload } from "./src/lib/ytdlp.ts";`,
        `export { PausedError } from "./src/lib/run.ts";`,
        `export { pruneArchive } from "./src/lib/playlist-archive.ts";`,
        `export { liveTemplateIn } from "./src/lib/live.ts";`,
        `export { readFileName, forMedia, DEFAULT_FILE_NAME } from "./src/lib/file-name.ts";`,
        `export { composeVideoFormat } from "./src/lib/video-format.ts";`,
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
// 1  Templates

const BASE_INFO = {
  _type: "video",
  id: "dQw4w9WgXcQ",
  title: "A Title",
  fulltitle: "A Title",
  uploader: "Some Uploader",
  channel: "Some Channel",
  upload_date: "20261220",
  extractor: "youtube",
  extractor_key: "Youtube",
  // Not a real site's address: when processing an info file fails, yt-dlp falls back to downloading its webpage_url.
  webpage_url: "http://127.0.0.1:9/watch?v=dQw4w9WgXcQ",
  webpage_url_domain: "youtube.com",
  ext: "mp4",
  formats: [
    { format_id: "137", url: "http://127.0.0.1:9/v.mp4", ext: "mp4", height: 1080, vcodec: "avc1", acodec: "none" },
    { format_id: "140", url: "http://127.0.0.1:9/a.m4a", ext: "m4a", vcodec: "none", acodec: "mp4a" },
    { format_id: "18", url: "http://127.0.0.1:9/p.mp4", ext: "mp4", height: 360, vcodec: "avc1", acodec: "mp4a" },
  ],
};

/**
 * The file name yt-dlp gives `info` with `-o template` and `-f format`, with no network and no config. yt-dlp drops
 * `playlist_index` from an info file it loads (a playlist's own info file has no entries left to process), so
 * `playlist_index` is passed in and put into the template where the playlist number goes.
 */
function render(info, template, format = "137+140", playlistIndex) {
  if (playlistIndex !== undefined) {
    template = template.replace("%(playlist_index)03d", String(playlistIndex).padStart(3, "0"));
  }
  const file = path.join(scratch, `info-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, JSON.stringify(info));
  const run = spawnSync(
    tools.ytdlp,
    // The proxy is a closed port: should yt-dlp ever reach for the network here, it fails at once, on this computer.
    [
      ...["--ignore-config", "--proxy", "http://127.0.0.1:9", "--load-info-json", file],
      ...["-f", format, "--print", "filename", "-o", template],
    ],
    { encoding: "utf8" },
  );
  if (run.status !== 0) return { error: run.stderr.trim().split("\n").pop() };
  return { name: run.stdout.replace(/\r?\n$/, "") };
}

function safeName(name, folder, label, info, extra = ".f137.webm.part") {
  const g = 1;
  const base = path.basename(name);
  check(g, path.dirname(name) === folder, `${label}: the file is in the folder itself (${path.dirname(name)})`);
  // A title that starts with a dot gives a hidden name when the name starts with it, the default template's too:
  // yt-dlp keeps a field's leading dot. What is typed in the preference never adds one.
  const dotted = [info.title, info.uploader].some((v) => v?.startsWith("."));
  check(g, !base.startsWith(".") || dotted, `${label}: not hidden (${JSON.stringify(base.slice(0, 40))})`);
  check(g, !/\bNA\b/.test(base), `${label}: no NA`);
  // eslint-disable-next-line no-control-regex
  check(g, !/[\u0000-\u001f]/.test(base), `${label}: no control character`);
  const bytes = Buffer.byteLength(base) + Buffer.byteLength(extra);
  check(g, bytes < 255, `${label}: ${bytes} bytes with ${extra} (under 255)`);
}

async function checkTemplates(m) {
  console.log("\n1  templates through yt-dlp --load-info-json --print filename");
  const g = 1;
  const folder = path.join(scratch, "out 100% here");
  const read = (text) => {
    const r = m.readFileName(text);
    if (!r.ok) throw new Error(`${text}: ${r.reason}`);
    return r.fileName;
  };
  const playlistInfo = { ...BASE_INFO, playlist_title: "My List", playlist: "My List" };

  // The default, against the raw templates the extension passed before the preference (6fb0d5e56).
  const old = {
    plain: path.join(folder.replace(/%/g, "%%"), "%(title).180B (%(id)s).%(ext)s"),
    playlist: path.join(
      folder.replace(/%/g, "%%"),
      "%(playlist_title,playlist|Playlist).120B",
      "%(playlist_index)03d - %(title).170B (%(id)s).%(ext)s",
    ),
    suffixed: path.join(folder.replace(/%/g, "%%"), "%(title).160B (%(id)s) [de].%(ext)s"),
    live: path.join(folder.replace(/%/g, "%%"), "%(fulltitle,title).160B (%(id)s) 2026-12-20 05.02.07.%(ext)s"),
  };
  const at = new Date(2026, 11, 20, 5, 2, 7);
  for (const info of [BASE_INFO, { ...BASE_INFO, title: "漢".repeat(300) }, { ...BASE_INFO, title: "a/b:c%d" }]) {
    const label = `default, title ${JSON.stringify(info.title.slice(0, 12))}`;
    check(g, m.outputTemplateIn(folder) === old.plain, `${label}: plain template unchanged`);
    check(g, render(info, m.outputTemplateIn(folder)).name === render(info, old.plain).name, `${label}: same name`);
    check(
      g,
      render(playlistInfo, m.playlistTemplateIn(folder), undefined, 7).name ===
        render(playlistInfo, old.playlist, undefined, 7).name,
      `${label}: same playlist name`,
    );
    check(
      g,
      render(info, m.suffixedTemplateIn(folder, " [de]")).name === render(info, old.suffixed).name,
      `${label}: same dub name`,
    );
    const liveOf = { ...info, is_live: true, live_status: "is_live" };
    check(g, m.liveTemplateIn(folder, at) === old.live, `${label}: live template unchanged`);
    const newLive = render(liveOf, m.liveTemplateIn(folder, at));
    check(g, newLive.name && newLive.name === render(liveOf, old.live).name, `${label}: same live name`);
  }
  // yt-dlp adds the date and minute to a live stream's title itself; `fulltitle` keeps the title as it was.
  const liveInfo = { ...BASE_INFO, is_live: true, live_status: "is_live" };
  const dated = render(liveInfo, path.join(folder, "%(title)s.%(ext)s"));
  console.log(`    (a live stream's title as yt-dlp gives it: ${JSON.stringify(path.basename(dated.name ?? ""))})`);
  const live = render(liveInfo, m.liveTemplateIn(folder, at, read("{title} - {uploader}")));
  check(g, live.name?.endsWith("A Title - Some Uploader 2026-12-20 05.02.07.mp4"), `live: fulltitle, stamp last (${live.name && path.basename(live.name)})`);

  // Every token, and what a missing one leaves.
  const all = read("{uploader} - {title} [{date}] {site} {resolution} ({id})");
  const full = render(BASE_INFO, m.outputTemplateIn(folder, all));
  check(
    g,
    full.name && path.basename(full.name) === "Some Uploader - A Title [2026-12-20] youtube.com 1080p (dQw4w9WgXcQ).mp4",
    `every token: ${full.name ? path.basename(full.name) : full.error}`,
  );
  const bare = { ...BASE_INFO };
  for (const k of ["uploader", "channel", "upload_date", "webpage_url_domain"]) delete bare[k];
  const missing = render(bare, m.outputTemplateIn(folder, all), "18");
  check(
    g,
    missing.name && path.basename(missing.name) === "A Title 360p (dQw4w9WgXcQ).mp4",
    `missing uploader, date and site leave nothing: ${missing.name ? path.basename(missing.name) : missing.error}`,
  );
  const channelOnly = { ...bare, channel: "Chan" };
  const chan = render(channelOnly, m.outputTemplateIn(folder, read("{uploader} - {title}")), "18");
  check(g, chan.name && path.basename(chan.name) === "Chan - A Title.mp4", `uploader falls back to the channel: ${chan.name && path.basename(chan.name)}`);
  const audio = render(BASE_INFO, m.outputTemplateIn(folder, m.forMedia(all, true)), "140");
  check(
    g,
    audio.name && path.basename(audio.name) === "Some Uploader - A Title [2026-12-20] youtube.com (dQw4w9WgXcQ).m4a",
    `audio has no resolution: ${audio.name ? path.basename(audio.name) : audio.error}`,
  );
  const listed = render(playlistInfo, m.playlistTemplateIn(folder, read("{uploader} - {title}")), undefined, 7);
  check(
    g,
    listed.name && path.basename(listed.name) === "007 - Some Uploader - A Title (dQw4w9WgXcQ).mp4",
    `playlist: number first, id added: ${listed.name && path.basename(listed.name)}`,
  );

  // Hostile titles and typed text.
  const hostile = [
    { label: "CJK title of 300", info: { ...BASE_INFO, title: "漢".repeat(300), uploader: "字".repeat(100) } },
    {
      label: "title with / .. % and control characters",
      info: { ...BASE_INFO, title: "../../etc/passwd %(id)s 100% \u0007\u001b[31m" },
    },
    { label: "dot title", info: { ...BASE_INFO, title: ".hidden", uploader: ".x" } },
  ];
  const typed = [
    "{uploader} - {title} [{date}] {site} {resolution} ({id})",
    "{title}",
    ".{title}",
    "%(id)s {title} 100%",
    '{title} <>:"|?*\u0007',
    "{uploader}{uploader}{title}{title}{id}",
  ];
  for (const text of typed) {
    const fileName = read(text);
    for (const { label, info } of hostile) {
      for (const [kind, template] of [
        ["plain", m.outputTemplateIn(folder, fileName)],
        ["dub", m.suffixedTemplateIn(folder, " [0-01-30 to 0-02-45]", fileName)],
        ["live", m.liveTemplateIn(folder, at, fileName)],
      ]) {
        const r = render(info, template);
        if (!check(g, r.name, `${JSON.stringify(text)} ${kind}, ${label}: renders${r.error ? `: ${r.error}` : ""}`)) continue;
        safeName(r.name, folder, `${JSON.stringify(text)} ${kind}, ${label}`, info);
      }
      const r = render({ ...info, playlist_title: "L" }, m.playlistTemplateIn(folder, fileName), undefined, 12345);
      if (check(g, r.name, `${JSON.stringify(text)} playlist, ${label}: renders`)) {
        safeName(r.name, path.join(folder, "L"), `${JSON.stringify(text)} playlist, ${label}`, info);
      }
    }
  }
  const dotDefault = render({ ...BASE_INFO, title: ".hidden" }, m.outputTemplateIn(folder));
  console.log(`    (the default template with the title ".hidden" gives ${JSON.stringify(path.basename(dotDefault.name ?? ""))})`);
  check(g, path.basename(dotDefault.name ?? "").startsWith(".hidden ("), "a dot title is hidden with the default too (yt-dlp's, not the preference's)");
  const dotTyped = render(BASE_INFO, m.outputTemplateIn(folder, read(". .{title}")));
  check(g, path.basename(dotTyped.name ?? "") === "A Title.mp4", `a typed leading dot is dropped: ${dotTyped.name && path.basename(dotTyped.name)}`);
  const literal = render(BASE_INFO, m.outputTemplateIn(folder, read("%(id)s {title} 100%")));
  check(g, literal.name && path.basename(literal.name) === "%(id)s A Title 100%.mp4", `typed % is text: ${literal.name && path.basename(literal.name)}`);
  for (const text of ["../{title}", "{title}/{id}", "{views}", "   ", "plain", "{date}", "{resolution}", "{uploader} {site}"]) {
    check(g, !m.readFileName(text).ok, `${JSON.stringify(text)} is refused (falls back to the default)`);
  }
  // What a template of only optional tokens would have given: a hidden `.mp4`, the reason it is refused.
  const optionalOnly = render(bare, path.join(folder, "%(upload_date>%Y-%m-%d|)s.%(ext)s"), "18");
  console.log(`    (a {date}-only name without an upload date would be ${JSON.stringify(path.basename(optionalOnly.name ?? ""))})`);

  // A long field keeps its separator; a missing one leaves none (the value is cut apart from its separators).
  const long = { ...BASE_INFO, uploader: "U".repeat(120), webpage_url_domain: `${"s".repeat(60)}.com` };
  const short = { ...bare, uploader: "Bob", webpage_url_domain: "x.com" };
  for (const [text, longRe, shortName, missingName] of [
    ["{uploader} - {title}", /^U+ - A Title\.mp4$/, "Bob - A Title.mp4", "A Title.mp4"],
    ["{title} - {uploader}", /^A Title - U+\.mp4$/, "A Title - Bob.mp4", "A Title.mp4"],
    ["[{site}] {title}", /^\[s+\] A Title\.mp4$/, "[x.com] A Title.mp4", "A Title.mp4"],
    ["{title} [{uploader}]", /^A Title \[U+\]\.mp4$/, "A Title [Bob].mp4", "A Title.mp4"],
    ["{uploader} - {title} ({id})", /^U+ - A Title \(dQw4w9WgXcQ\)\.mp4$/, "Bob - A Title (dQw4w9WgXcQ).mp4", "A Title (dQw4w9WgXcQ).mp4"],
  ]) {
    const template = m.outputTemplateIn(folder, read(text));
    const l = render(long, template, "18");
    const sh = render(short, template, "18");
    const mi = render(bare, template, "18");
    const base = (r) => (r.name ? path.basename(r.name) : r.error);
    check(g, l.name && longRe.test(path.basename(l.name)), `${JSON.stringify(text)}, long field keeps its separator: ${base(l)}`);
    check(g, base(sh) === shortName, `${JSON.stringify(text)}, short field: ${base(sh)}`);
    check(g, base(mi) === missingName, `${JSON.stringify(text)}, missing field leaves no separator: ${base(mi)}`);
  }
  // Round brackets stay: yt-dlp refuses them inside a field's expression (`%(uploader& (|)s`).
  const round = render(bare, m.outputTemplateIn(folder, read("{title} ({uploader})")), "18");
  check(g, round.name && path.basename(round.name) === "A Title ().mp4", `round brackets are text: ${round.name && path.basename(round.name)}`);
  const refusedParen = render(bare, path.join(folder, "%(title)s%(uploader& (|)s.%(ext)s"), "18");
  console.log(`    (a bracket in a field's expression: ${refusedParen.error ?? refusedParen.name})`);
  check(g, refusedParen.error, "yt-dlp refuses a round bracket inside a field's expression");

  // A playlist's name always ends with ` (id)`, wherever the template puts `{id}`, and the archive finds it there.
  const listDir = path.join(scratch, "archive check");
  const listFolder = path.join(listDir, "L");
  fs.mkdirSync(listFolder, { recursive: true });
  const ids = [];
  for (const [n, text] of ["{id} - {title}", "{title}_{id}", "{id}-{title}", "{uploader} - {title} ({id})", "{title}"].entries()) {
    const id = `id${n}${"x".repeat(8)}`;
    ids.push(id);
    const r = render({ ...playlistInfo, id, playlist_title: "L" }, m.playlistTemplateIn(listDir, read(text)), undefined, n + 1);
    const name = r.name ? path.basename(r.name) : "";
    check(g, name.endsWith(` (${id}).mp4`), `playlist ${JSON.stringify(text)} ends with the id in brackets: ${name || r.error}`);
    check(g, name.split(id).length - 1 <= 2, `playlist ${JSON.stringify(text)}: the id at most twice`);
    if (name) fs.writeFileSync(path.join(listFolder, name), "");
  }
  // A short id that is only a word of another name: its video's file is gone, so its entry goes.
  fs.writeFileSync(path.join(listFolder, "009 - Song 123 remix (zzzzzzzzzzz).mp4"), "");
  const archive = path.join(scratch, "archive.txt");
  fs.writeFileSync(archive, [...ids, "123"].map((id) => `youtube ${id}\n`).join(""));
  m.pruneArchive(archive, listDir, "video");
  const kept = fs.readFileSync(archive, "utf8").trim().split("\n");
  check(g, ids.every((id) => kept.includes(`youtube ${id}`)), `the archive keeps every saved video (${kept.length})`);
  check(g, !kept.includes("youtube 123"), "and drops an id that is only a word of another name");
}

// ---------------------------------------------------------------------------------------------------------------
// The test video and the server

function makeSource(dir) {
  const file = path.join(dir, "source.mp4");
  const run = spawnSync(
    tools.ffmpeg,
    [
      ...["-hide_banner", "-v", "error", "-y"],
      ...["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=3"],
      ...["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=3"],
      ...["-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", file],
    ],
    { encoding: "utf8" },
  );
  if (run.status !== 0) throw new Error(`ffmpeg could not make the test video: ${run.stderr}`);
  return file;
}

/** Serves `source` at /<name>.mp4 and answers /blocked.mp4 with HTTP 429. Logs each request. */
async function startServer(source) {
  const size = fs.statSync(source).size;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://local");
    console.log(`    [server] ${req.method} ${url.pathname} Range: ${req.headers.range ?? "(none)"}`);
    if (url.pathname.endsWith("/blocked.mp4")) {
      res.writeHead(429, { "Content-Type": "text/plain" });
      return res.end("Too Many Requests\n");
    }
    if (!/^\/[\w .-]+\.mp4$/.test(decodeURIComponent(url.pathname))) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": String(size), "Accept-Ranges": "bytes" });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(source).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)) };
}

// ---------------------------------------------------------------------------------------------------------------
// 2  Config through the worker

async function until(what, fn, ms = 60_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`no ${what} within ${ms / 1000} s`);
    await sleep(100);
  }
}

async function checkConfig(m, server) {
  console.log("\n2  yt-dlp config through the built worker");
  const g = 2;
  const config = path.join(xdg, "yt-dlp", "config");
  fs.mkdirSync(path.dirname(config), { recursive: true });
  fs.writeFileSync(config, "--restrict-filenames\n");
  // `-v` prints the config files it loaded in its debug header, which `--version` alone skips: a simulated run of an
  // info file, offline (a closed port as the proxy), shows it.
  const info = path.join(scratch, "verbose-info.json");
  fs.writeFileSync(info, JSON.stringify(BASE_INFO));
  const verbose = spawnSync(
    tools.ytdlp,
    ["-v", "--proxy", "http://127.0.0.1:9", "--load-info-json", info, "-f", "18", "--simulate"],
    { encoding: "utf8", env: process.env },
  );
  const loaded = (verbose.stderr + verbose.stdout)
    .split("\n")
    .filter((line) => /config/i.test(line))
    .map((line) => line.slice(0, 140));
  console.log(`    yt-dlp -v says:\n      ${loaded.join("\n      ")}`);
  check(g, loaded.some((line) => line.includes(config)), "this yt-dlp reads the test config from XDG_CONFIG_HOME");
  check(g, !loaded.some((line) => line.includes(realHome)), "and no config under the real home folder");
  check(g, os.homedir() === home && process.env.HOME === home, `HOME is the scratch folder (${home})`);

  const jobsRoot = path.join(scratch, "jobs");
  const env = { jobsRoot, workerPath: WORKER, execPath: process.execPath, maxAtOnce: null };
  const run = async (name, useConfig) => {
    const out = path.join(scratch, `config-${name}`);
    fs.mkdirSync(out, { recursive: true });
    const link = `http://127.0.0.1:${server.port}/my%20clip%20${name}.mp4`;
    const job = {
      ...m.videoJob({
        init: { kind: "video", url: link, folder: out, format: "Best · MP4" },
        binaryPath: tools.ytdlp,
        options: {
          url: link,
          format: m.composeVideoFormat({ mediaType: "video", quality: "best", container: "mp4", audioFormat: "mp3" }),
          outputTemplate: m.outputTemplateIn(out),
          ffmpegPath: tools.ffmpeg,
          idleMs: 60_000,
          ...(useConfig === undefined ? {} : { useConfig }),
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
    const result = await until(`result of ${name}`, () => m.readJob(dir)?.result);
    const files = fs.readdirSync(out);
    console.log(`    ${name}: ${result.outcome.ok ? "ok" : result.outcome.error?.message} → ${files.join(", ")}`);
    return { result, files };
  };
  const ignored = await run("default", undefined);
  check(g, ignored.result.outcome.ok, "default order (no useConfig): downloaded");
  check(
    g,
    ignored.files.some((f) => f.includes(" ")) && !ignored.files.some((f) => f.includes("_")),
    `default order: config ignored, the name keeps its spaces (${ignored.files.join(", ")})`,
  );
  const used = await run("asked", true);
  check(g, used.result.outcome.ok, "useConfig: true: downloaded");
  check(
    g,
    used.files.length > 0 && used.files.every((f) => f.startsWith("my_clip_asked")),
    `useConfig: true: config applied, --restrict-filenames gave underscores (${used.files.join(", ")})`,
  );
  // Back to no config, for check 3.
  fs.rmSync(config);
}

// ---------------------------------------------------------------------------------------------------------------
// 3  Media URLs

async function checkMediaUrls(m, server) {
  console.log("\n3  fetchMediaUrls against the local server");
  const g = 3;
  const link = `http://127.0.0.1:${server.port}/media.mp4`;
  const before = fs.readdirSync(scratch, { recursive: true }).length;
  for (const [label, format] of [
    ["video, Best · MP4", m.composeVideoFormat({ mediaType: "video", quality: "best", container: "mp4", audioFormat: "mp3" })],
    // Not a capped quality: the served file's height is unknown to yt-dlp, and `[height<=720]` takes no such format,
    // in a download as here.
    ["video, Smallest · WebM", m.composeVideoFormat({ mediaType: "video", quality: "smallest", container: "webm", audioFormat: "mp3" })],
    ["audio", m.composeVideoFormat({ mediaType: "audio", quality: "best", container: "mp4", audioFormat: "mp3" })],
  ]) {
    try {
      const urls = await m.fetchMediaUrls(tools.ytdlp, { url: link, format, ffmpegPath: tools.ffmpeg, timeoutMs: 30_000 });
      check(g, urls.length === 1 && urls[0] === link, `${label}: ${JSON.stringify(urls)}`);
    } catch (error) {
      check(g, false, `${label}: ${error.message}`);
    }
  }
  check(g, fs.readdirSync(scratch, { recursive: true }).length === before, "nothing was written anywhere here");
  const blocked = `http://127.0.0.1:${server.port}/blocked.mp4?sig=SECRET`;
  try {
    await m.fetchMediaUrls(tools.ytdlp, { url: blocked, format: "b#mp4", timeoutMs: 30_000 });
    check(g, false, "a 429 fails");
  } catch (error) {
    console.log(`    the 429's error: ${error.message}`);
    check(g, /429/.test(error.message), "a 429 fails with yt-dlp's error");
    check(g, !error.message.includes("SECRET") && !error.message.includes("/blocked.mp4"), "with no URL in it beyond the host");
  }
}

// ---------------------------------------------------------------------------------------------------------------
// 4  The cover of a custom name

/** A tiny WebP picture (1×1), as a site's poster. */
const WEBP = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");

/**
 * A page yt-dlp's generic extractor reads as one video with a poster: title "Holiday", the video at /cover-v.mp4 and
 * the poster at /cover-t.webp. `slow()` makes the video trickle (for a stop or a pause mid-download). Ranges are
 * honoured, so a resumed download asks for the rest only. Every request is logged.
 */
async function startCoverServer(video) {
  let slow = false;
  // The poster is a picture ffmpeg cannot read ("webp" or "jpg"): the download succeeds and its cover fails.
  let badCover = false;
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(`${req.method} ${req.url} ${req.headers.range ?? ""}`.trim());
    if (req.url.startsWith("/watch")) {
      res.writeHead(200, { "Content-Type": "text/html" });
      return res.end(
        `<html><head><title>Holiday</title><meta property="og:title" content="Holiday"></head>` +
          `<body><video poster="${badCover ? `/cover-bad.${badCover}` : "/cover-t.webp"}" src="/cover-v.mp4"></video></body></html>`,
      );
    }
    if (req.url === "/cover-t.webp") {
      res.writeHead(200, { "Content-Type": "image/webp", "Content-Length": WEBP.length });
      return res.end(WEBP);
    }
    if (req.url === "/cover-bad.jpg" || req.url === "/cover-bad.webp") {
      const jpg = req.url.endsWith(".jpg");
      const bad = Buffer.from(jpg ? "\xff\xd8\xff\xe0 not a picture at all" : "RIFF\x1a\x00\x00\x00WEBPVP8L garbage", "latin1");
      res.writeHead(200, { "Content-Type": jpg ? "image/jpeg" : "image/webp", "Content-Length": bad.length });
      return res.end(bad);
    }
    if (req.url !== "/cover-v.mp4") {
      res.writeHead(404);
      return res.end();
    }
    const size = fs.statSync(video).size;
    const range = /bytes=(\d+)-/.exec(req.headers.range ?? "");
    const start = range ? Number(range[1]) : 0;
    res.writeHead(range ? 206 : 200, {
      "Content-Type": "video/mp4",
      "Content-Length": String(size - start),
      "Accept-Ranges": "bytes",
      ...(range ? { "Content-Range": `bytes ${start}-${size - 1}/${size}` } : {}),
    });
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(video, { start, highWaterMark: 16 * 1024 });
    if (!slow) return stream.pipe(res);
    stream.on("data", (chunk) => {
      stream.pause();
      res.write(chunk);
      setTimeout(() => stream.resume(), 60);
    });
    stream.on("end", () => res.end());
    res.on("close", () => stream.destroy());
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: server.address().port,
    requests,
    slow: (on) => (slow = on),
    badCover: (on) => (badCover = on),
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}

function makeLongSource(dir) {
  const file = path.join(dir, "cover-source.mp4");
  const run = spawnSync(
    tools.ffmpeg,
    [
      ...["-hide_banner", "-v", "error", "-y"],
      ...["-f", "lavfi", "-i", "testsrc2=size=320x180:rate=25:duration=20"],
      ...["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=20"],
      ...["-pix_fmt", "yuv420p", "-b:v", "1500k", "-c:a", "aac", "-shortest", "-movflags", "+faststart", file],
    ],
    { encoding: "utf8" },
  );
  if (run.status !== 0) throw new Error(`ffmpeg could not make the test video: ${run.stderr}`);
  return file;
}

/** Everything in `dir`, folders with a slash, files with their text when they are a few bytes. */
function listing(dir) {
  const out = [];
  const walk = (d, prefix) => {
    for (const name of fs.readdirSync(d).sort()) {
      const file = path.join(d, name);
      if (fs.statSync(file).isDirectory()) {
        out.push(`${prefix}${name}/`);
        walk(file, `${prefix}${name}/`);
      } else {
        const size = fs.statSync(file).size;
        out.push(`${prefix}${name}${size < 16 ? `=${fs.readFileSync(file, "utf8")}` : ` (${size} B)`}`);
      }
    }
  };
  walk(dir, "");
  return out;
}

async function checkCover(m) {
  console.log("\n4  the cover of a custom name, with the real yt-dlp against 127.0.0.1");
  const g = 4;
  const server = await startCoverServer(makeLongSource(scratch));
  try {
    const link = `http://127.0.0.1:${server.port}/watch?v=1`;
    const folder = path.join(scratch, "cover 100% here");
    fs.mkdirSync(folder);
    const fileName = m.readFileName("{title}").fileName;
    const options = {
      url: link,
      format: m.composeVideoFormat({ mediaType: "video", quality: "best", container: "mp4", audioFormat: "mp3" }),
      outputTemplate: m.outputTemplateIn(folder, fileName),
      ffmpegPath: tools.ffmpeg,
      embedMetadata: true,
      customName: true,
      idleMs: 60_000,
    };
    // What the cover's names can be beside the video (yt-dlp's generic extractor titles it "Holiday (1)").
    const probe = await new Promise((resolve) => {
      const c = spawn(tools.ytdlp, ["--ignore-config", "--simulate", "--print", "%(title)s", link]);
      let out = "";
      c.stdout.on("data", (d) => (out += d));
      c.on("close", () => resolve(out.trim()));
    });
    console.log(`    the page's title as yt-dlp reads it: ${JSON.stringify(probe)}`);
    const pictures = ["webp", "jpg", "png"].map((ext) => path.join(folder, `${probe}.${ext}`));
    for (const picture of pictures) fs.writeFileSync(picture, `mine ${path.extname(picture)}`);
    const before = listing(folder);

    // a) A whole download, run by hand with the extension's arguments so yt-dlp's own lines can be shown.
    const args = m.buildVideoDownloadArgs(options);
    console.log(`    arguments: ${args.slice(0, args.indexOf("--ffmpeg-location")).join(" ")} … ${args.includes("--embed-thumbnail") ? "--embed-thumbnail" : "(no --embed-thumbnail)"}`);
    const said = await new Promise((resolve) => {
      const c = spawn(tools.ytdlp, args);
      let out = "";
      c.stdout.on("data", (d) => (out += d));
      c.stderr.on("data", (d) => (out += d));
      c.on("close", (code) => resolve({ code, out }));
    });
    const lines = said.out
      .split("\n")
      .filter((l) => /thumbnail|Deleting|MoveFiles|EmbedThumbnail|ThumbnailsConvertor|Merger|WARNING|ERROR|Destination/i.test(l))
      .map((l) => l.replace(scratch, "<scratch>"));
    console.log(`    yt-dlp said:\n      ${lines.join("\n      ")}`);
    check(g, said.code === 0, `the download ends well (exit ${said.code})`);
    const video = path.join(folder, `${probe}.mp4`);
    const streams = spawnSync(
      path.join(path.dirname(tools.ffmpeg), "ffprobe"),
      ["-v", "error", "-show_entries", "stream=codec_name:stream_disposition=attached_pic", "-of", "compact", video],
      { encoding: "utf8" },
    ).stdout;
    check(g, /attached_pic=1/.test(streams), `the cover is embedded (${streams.trim().split("\n").join("; ")})`);
    check(g, lines.some((l) => /Writing video thumbnail .* to: .*\/\.the-downloader-[0-9a-f]{12}\//.test(l)), "the cover is written in the download's own folder");
    check(g, !lines.some((l) => /Deleting existing file/.test(l)), "yt-dlp deletes no file of the folder");
    for (const picture of pictures) {
      check(g, fs.readFileSync(picture, "utf8") === `mine ${path.extname(picture)}`, `${path.basename(picture)} is untouched`);
    }
    // yt-dlp leaves its emptied temporary folder; `runVideoDownload` removes it (b and c below).
    fs.rmSync(video);
    for (const name of fs.readdirSync(folder)) {
      if (name.startsWith(".the-downloader-")) fs.rmdirSync(path.join(folder, name));
    }

    // b) Through runVideoDownload, as the worker runs it: the folder is left as it was, plus the video.
    const whole = await m.runVideoDownload(tools.ytdlp, options, () => undefined);
    check(g, whole.filePath === video, `runVideoDownload saves ${path.basename(whole.filePath)}`);
    const afterWhole = listing(folder);
    check(
      g,
      JSON.stringify(afterWhole) === JSON.stringify([...before, `${probe}.mp4 (${fs.statSync(video).size} B)`].sort()),
      `nothing else is left: ${afterWhole.join(", ")}`,
    );
    fs.rmSync(video);

    // c) A stop mid-download: the partial file, the cover and the download's folder are removed.
    server.slow(true);
    const stop = new AbortController();
    const states = [];
    const stopped = m.runVideoDownload(tools.ytdlp, { ...options, abortSignal: stop.signal, onCleanupState: (st) => states.push(st) }, () => undefined);
    await until("a partial file", () => states.some((st) => st.destinations.length > 0), 30_000);
    await sleep(1500);
    const midway = listing(folder);
    console.log(`    mid-download: ${midway.join(", ")}`);
    console.log(`    what a stop would undo: ${JSON.stringify(states.at(-2) ?? states.at(-1)).replaceAll(scratch, "<scratch>")}`);
    check(g, (states.at(-2) ?? states.at(-1)).extras.some((f) => /\.the-downloader-[0-9a-f]{12}\//.test(f)), "the cover is in the run's cleanup list");
    stop.abort();
    await stopped.then(() => check(g, false, "a stop rejects"), () => undefined);
    check(g, JSON.stringify(listing(folder)) === JSON.stringify(before), `a stop leaves the folder as it was: ${listing(folder).join(", ")}`);
    check(g, !fs.readdirSync(folder).some((n) => n.startsWith(".the-downloader-")), "no .the-downloader-* folder remains after the stop");

    // d) A pause keeps the `.part` in the download's folder, and the next run goes on from it.
    const pause = new AbortController();
    const pausedStates = [];
    const paused = m.runVideoDownload(tools.ytdlp, { ...options, pauseSignal: pause.signal, onCleanupState: (st) => pausedStates.push(st) }, () => undefined);
    await until("a partial file", () => pausedStates.some((st) => st.destinations.length > 0), 30_000);
    await sleep(1500);
    pause.abort();
    const pausedWith = await paused.then(() => "resolved", (error) => error);
    check(g, pausedWith instanceof m.PausedError, `a pause rejects with PausedError (${pausedWith?.name ?? pausedWith})`);
    const kept = listing(folder);
    console.log(`    after the pause: ${kept.join(", ")}`);
    check(g, kept.some((f) => /^\.the-downloader-[0-9a-f]{12}\/.*\.part /.test(f)), "the .part stays in the download's folder");
    check(g, !kept.some((f) => /\.(webp|jpg|png)/.test(f) && f.startsWith(".the-downloader-")), "the cover written for it does not");
    server.slow(false);
    const asked = server.requests.length;
    const resumed = await m.runVideoDownload(tools.ytdlp, options, () => undefined);
    const ranges = server.requests.slice(asked).filter((r) => r.includes("/cover-v.mp4"));
    console.log(`    the resumed run asked for: ${ranges.join(", ")}`);
    check(g, ranges.some((r) => /bytes=[1-9]\d*-/.test(r)), "the resumed run goes on from the .part (a Range request)");
    check(g, resumed.filePath === video, "and saves the video");
    check(
      g,
      JSON.stringify(listing(folder)) === JSON.stringify([...before, `${probe}.mp4 (${fs.statSync(video).size} B)`].sort()),
      `nothing else is left after the resume: ${listing(folder).join(", ")}`,
    );
    for (const picture of pictures) {
      check(g, fs.readFileSync(picture, "utf8") === `mine ${path.extname(picture)}`, `${path.basename(picture)} is still untouched`);
    }

    // e) A cover ffmpeg cannot convert (MP4) or embed (MP3): yt-dlp fails after the whole file is downloaded, in the
    //    download's folder. The file ends in the download folder, as it does there without a folder of its own, and
    //    nothing else is left.
    fs.rmSync(video);
    const cases = [
      { label: "MP4, a cover ffmpeg cannot convert", bad: "webp", opts: options, file: video, min: 19 },
      {
        label: "MP3, a cover ffmpeg cannot embed",
        bad: "jpg",
        opts: { ...options, format: m.composeVideoFormat({ mediaType: "audio", quality: "best", container: "mp4", audioFormat: "mp3" }) },
        file: path.join(folder, `${probe}.mp3`),
        min: 19,
      },
    ];
    for (const c of cases) {
      server.badCover(c.bad);
      const failedWith = await m.runVideoDownload(tools.ytdlp, c.opts, () => undefined).then(() => undefined, (error) => error);
      server.badCover(false);
      const errors = String(failedWith?.message ?? failedWith).split("\n").filter((l) => /ERROR/.test(l));
      console.log(`    ${c.label}: ${errors.join(" | ").replaceAll(scratch, "<scratch>")}`);
      check(g, failedWith instanceof Error && /Postprocessing: Conversion failed/.test(failedWith.message), `${c.label}: the download fails after it is downloaded`);
      const afterFailure = listing(folder);
      console.log(`    after the failure: ${afterFailure.join(", ")}`);
      const there = fs.existsSync(c.file);
      check(g, there, `${c.label}: the finished file is in the download folder (${path.basename(c.file)})`);
      const playable = spawnSync(
        path.join(path.dirname(tools.ffmpeg), "ffprobe"),
        ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", c.file],
        { encoding: "utf8" },
      );
      check(g, playable.status === 0 && Number(playable.stdout) > c.min, `${c.label}: and whole (${playable.stdout.trim()} s)`);
      check(g, !fs.readdirSync(folder).some((n) => n.startsWith(".the-downloader-")), `${c.label}: no .the-downloader-* folder remains`);
      check(
        g,
        there && JSON.stringify(afterFailure) === JSON.stringify([...before, `${path.basename(c.file)} (${fs.statSync(c.file).size} B)`].sort()),
        `${c.label}: nothing else is left`,
      );
      for (const picture of pictures) {
        check(g, fs.readFileSync(picture, "utf8") === `mine ${path.extname(picture)}`, `${c.label}: ${path.basename(picture)} is untouched`);
      }
      if (there) fs.rmSync(c.file);
    }

    // f) A stop mid-download once more, with a `.part` of some size in the download's folder: nothing is left.
    server.slow(true);
    const stop2 = new AbortController();
    const states2 = [];
    const stopped2 = m.runVideoDownload(tools.ytdlp, { ...options, abortSignal: stop2.signal, onCleanupState: (st) => states2.push(st) }, () => undefined);
    await until("a partial file", () => states2.some((st) => st.destinations.length > 0), 30_000);
    await sleep(2500);
    const partial = listing(folder).find((f) => /^\.the-downloader-[0-9a-f]{12}\/.*\.part /.test(f));
    console.log(`    mid-download: ${partial}`);
    check(g, partial !== undefined, "the .part is in the download's folder before the stop");
    stop2.abort();
    await stopped2.then(() => check(g, false, "a stop rejects"), () => undefined);
    server.slow(false);
    check(g, !fs.readdirSync(folder).some((n) => n.startsWith(".the-downloader-")), "no .the-downloader-* folder remains after the second stop");
    check(g, JSON.stringify(listing(folder)) === JSON.stringify(before), `the folder is as it was: ${listing(folder).join(", ")}`);
  } finally {
    await server.close();
  }
}

// ---------------------------------------------------------------------------------------------------------------

let server;
let exitCode = 0;
try {
  console.log(`scratch=${scratch}`);
  console.log(`tools: ${JSON.stringify(tools)}`);
  const running = spawnSync("pgrep", ["-fl", "yt-dlp|gallery-dl|ffmpeg"], { encoding: "utf8" }).stdout.trim();
  console.log(`yt-dlp/gallery-dl/ffmpeg already running: ${running || "none"}`);
  const m = await loadModules();
  if (only.includes(1)) await checkTemplates(m);
  if (only.includes(2) || only.includes(3)) {
    server = await startServer(makeSource(scratch));
    if (only.includes(2)) await checkConfig(m, server);
    if (only.includes(3)) await checkMediaUrls(m, server);
  }
  if (only.includes(4)) await checkCover(m);
} catch (error) {
  console.error(`check error: ${error.stack ?? error.message}`);
  exitCode = 1;
} finally {
  await server?.close();
}

console.log("\n=== summary ===");
for (const group of [1, 2, 3, 4].filter((n) => only.includes(n))) {
  const mine = results.filter((r) => r.group === group);
  const failed = mine.filter((r) => !r.ok);
  if (mine.length === 0 || failed.length > 0) exitCode = 1;
  console.log(`${failed.length === 0 && mine.length > 0 ? "PASS" : "FAIL"}  ${group}: ${mine.length - failed.length}/${mine.length} checks`);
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
