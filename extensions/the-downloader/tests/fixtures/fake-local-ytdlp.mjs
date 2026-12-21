#!/usr/bin/env node
// A stand-in for yt-dlp for transcripts made on this Mac. Driven by the environment:
// FAKE_INFO: the metadata --dump-json prints (default: a whole dump of a video spoken in English, one minute long, no
// captions).
// FAKE_CAPTIONS=1: --write-sub writes abc.en.srt (captions found after all). FAKE_SUB_STDERR: --write-sub's stderr.
// An audio download (--format) prints its Destination and progress, writes <dir>/audio.webm (a .part first), then
// waits FAKE_AUDIO_HANG_MS, and exits FAKE_AUDIO_EXIT (default 0) with FAKE_AUDIO_STDERR. FAKE_AUDIO_COPY: a real
// recording copied as the audio. FAKE_LOG: a file that gets one JSON line of arguments per run.
import fs from "node:fs";
import path from "node:path";

process.on("SIGTERM", () => process.exit(143));
const args = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const write = (stream, text) => new Promise((resolve) => stream.write(text, () => resolve()));
if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify(args)}\n`);

const info =
  process.env.FAKE_INFO ||
  JSON.stringify({
    id: "abc",
    title: "A/B: Talk",
    extractor: "generic",
    language: "en",
    duration: 60,
    formats: [{ format_id: "251", vcodec: "none", acodec: "opus", ext: "webm" }],
  });

if (args.includes("--dump-json")) {
  process.stdout.write(`${info}\n`);
  process.exit(0);
}
const template = args[args.lastIndexOf("-o") + 1];
if (args.includes("--write-sub")) {
  if (process.env.FAKE_CAPTIONS) {
    fs.writeFileSync(
      path.join(path.dirname(template), "abc.en.srt"),
      "1\n00:00:00,000 --> 00:00:02,000\nhello captions\n\n",
    );
  }
  if (process.env.FAKE_SUB_STDERR) await write(process.stderr, `${process.env.FAKE_SUB_STDERR}\n`);
  process.exit(0);
}
if (args.includes("--format")) {
  // FAKE_INFO_SEEN: a file that gets a copy of the info JSON the run was handed (--load-info-json).
  const infoAt = args.indexOf("--load-info-json");
  if (infoAt >= 0 && process.env.FAKE_INFO_SEEN) fs.copyFileSync(args[infoAt + 1], process.env.FAKE_INFO_SEEN);
  const file = template.replace("%(ext)s", "webm");
  await write(process.stdout, `[download] Destination: ${file}\n`);
  fs.writeFileSync(`${file}.part`, "partial");
  await write(process.stdout, "THE-DOWNLOADER-PROGRESS:500:1000:NA:250:2\n");
  const hang = Number(process.env.FAKE_AUDIO_HANG_MS || 0);
  if (hang > 0) await sleep(hang);
  const exit = Number(process.env.FAKE_AUDIO_EXIT || 0);
  if (process.env.FAKE_AUDIO_STDERR) await write(process.stderr, `${process.env.FAKE_AUDIO_STDERR}\n`);
  if (exit === 0) {
    fs.rmSync(`${file}.part`, { force: true });
    if (process.env.FAKE_AUDIO_COPY) fs.copyFileSync(process.env.FAKE_AUDIO_COPY, file);
    else fs.writeFileSync(file, "audio bytes");
    await write(process.stdout, "THE-DOWNLOADER-PROGRESS:1000:1000:NA:250:0\n");
  }
  process.exit(exit);
}
process.exit(0);
